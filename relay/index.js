/* relay — the one small program that has to stay awake.

   It is a linked device on the bot's own WhatsApp number. It does two
   things and decides nothing:
     - every text written in a GROUP is handed to the `wa` function;
     - whatever the `wa` function says is approved, it posts.
   Private chats never leave this process: they are dropped on arrival,
   not stored and not forwarded. What may be read or written, and where,
   is decided in the database (wa_groups.listen / speak), not here. */
import makeWASocket, {
  useMultiFileAuthState, DisconnectReason, fetchLatestBaileysVersion, Browsers,
  isJidGroup, isPnUser, jidNormalizedUser, normalizeMessageContent,
} from 'baileys';
import pino from 'pino';
import { createServer } from 'node:http';
import { rm } from 'node:fs/promises';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { generateKeyPairSync, createPrivateKey, createPublicKey, createHash, sign as edSign } from 'node:crypto';

const env = (k, d = '') => (process.env[k] ?? d).trim();
const CFG = {
  fn: env('WA_FUNCTION_URL'),            // https://<project>.supabase.co/functions/v1/wa
  keyFile: env('KEY_FILE', './relay.key'),
  anon: env('SUPABASE_ANON_KEY'),        // the public key the app itself uses
  sbUrl: env('SUPABASE_URL'),
  phone: env('WA_PHONE').replace(/\D/g, ''), // normally empty: the number is given in the app
  authDir: env('AUTH_DIR', './auth'),
  port: Number(env('PORT', '0')),
};
const log = pino({ level: env('LOG_LEVEL', 'info') });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function checkConfig(c = CFG) {
  const miss = [];
  if (!/^https:\/\/.+\/functions\/v1\/wa$/.test(c.fn)) miss.push('WA_FUNCTION_URL');
  if (!c.anon) miss.push('SUPABASE_ANON_KEY');
  return miss;
}

/* ---------- this server's own key ----------
   There is no shared secret. On its first start the server makes a key
   pair and keeps the private half to itself. Everything it sends is signed,
   and the function listens only after the owner has approved this key in
   the app. */
let KEY = null;
export function loadKey(file = CFG.keyFile) {
  let priv;
  if (existsSync(file)) priv = createPrivateKey(readFileSync(file));
  else {
    priv = generateKeyPairSync('ed25519').privateKey;
    writeFileSync(file, priv.export({ type: 'pkcs8', format: 'pem' }), { mode: 0o600 });
  }
  const pubRaw = createPublicKey(priv).export({ type: 'spki', format: 'der' }).subarray(-32);
  const f = createHash('sha256').update(pubRaw).digest('hex').slice(0, 8).toUpperCase();
  return { priv, pub: pubRaw.toString('base64'), fp: f.slice(0, 4) + '-' + f.slice(4) };
}
export function signHeaders(key, raw, now = Date.now()) {
  const digest = createHash('sha256').update(raw).digest('hex');
  return { 'x-wa-key': key.pub, 'x-wa-ts': String(now), 'x-wa-sig': edSign(null, Buffer.from(now + '\n' + digest), key.priv).toString('base64') };
}

/* ---------- talking to the wa function ---------- */
async function call(op, body = {}) {
  const raw = JSON.stringify({ op, ...body });
  const r = await fetch(CFG.fn, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', apikey: CFG.anon, Authorization: 'Bearer ' + CFG.anon, ...signHeaders(KEY, raw) },
    body: raw,
    signal: AbortSignal.timeout(25000),
  });
  const t = await r.text();
  if (!r.ok) throw new Error('wa ' + op + ' ' + r.status + ': ' + t.slice(0, 200));
  try { return JSON.parse(t).result; } catch { return null; }
}
async function tellState(value) { try { await call('state', { value }); } catch (e) { log.warn({ err: e.message }, 'state not told'); } }

/* A message that could not be handed over is tried again, in order. */
const pending = [];
let draining = false;
async function handOver(msg) {
  pending.push(msg);
  if (draining) return;
  draining = true;
  let wait = 1000;
  while (pending.length) {
    try { await call('in', { msg: pending[0] }); pending.shift(); wait = 1000; }
    catch (e) {
      log.warn({ err: e.message, waiting: pending.length }, 'hand-over failed, will retry');
      if (pending.length > 500) pending.splice(0, pending.length - 500);
      await sleep(wait); wait = Math.min(wait * 2, 60000);
    }
  }
  draining = false;
}

/* ---------- reading a WhatsApp message ---------- */
export function textOf(message) {
  const c = normalizeMessageContent(message) || {};
  const text = c.conversation || c.extendedTextMessage?.text || c.imageMessage?.caption || c.videoMessage?.caption
    || c.documentMessage?.caption || '';
  const ctx = c.extendedTextMessage?.contextInfo || c.imageMessage?.contextInfo || c.videoMessage?.contextInfo
    || c.documentMessage?.contextInfo || null;
  return { text, ctx };
}
export function phoneOf(jid) {
  if (!jid || !isPnUser(jid)) return '';
  const user = jidNormalizedUser(jid).split('@')[0].split(':')[0];
  return /^\d{8,15}$/.test(user) ? '+' + user : '';
}

const recent = new Map();   // message id -> the message, so a reply can quote it
function remember(m) {
  recent.set(m.key.id, m);
  if (recent.size > 3000) recent.delete(recent.keys().next().value);
}
const groupNames = new Map();
/* The groups this number is in, by name. They are told to the app so a group
   can be set up there before anyone has written in it. Names only. */
export function groupList(all) {
  const list = Array.isArray(all) ? all : Object.values(all || {});
  return list.filter((g) => g && isJidGroup(g.id)).map((g) => ({ id: g.id, name: String(g.subject || '').slice(0, 200) }));
}
async function tellGroups(list) {
  try {
    for (const g of list) if (g.name) groupNames.set(g.id, g.name);
    for (let i = 0; i < list.length; i += 200) await call('groups', { groups: list.slice(i, i + 200) });
    if (list.length) log.info({ n: list.length }, 'groups told');
  } catch (e) { log.warn({ err: e.message }, 'groups not told'); }
}

/* Wait at the door until the owner lets this server in, then ask which
   number the bot is on. Both answers come from the app, not from a file. */
async function enrol() {
  let told = false;
  for (;;) {
    try {
      const r = await call('hello');
      if (r && r.approved) { log.info('approved by the owner'); return; }
      if (!told) { log.info('waiting for the owner to approve this server in the app - code ' + KEY.fp); told = true; }
    } catch (e) { log.warn({ err: e.message }, 'hello not answered'); }
    await sleep(20000);
  }
}
async function botNumber() {
  if (CFG.phone) return CFG.phone;
  let told = false;
  for (;;) {
    try {
      const c = await call('config');
      const d = String((c && c.phone) || '').replace(/\D/g, '');
      if (d) return d;
      if (!told) { await tellState({ state: 'needs_number' }); log.info('waiting for the bot number to be set in the app'); told = true; }
    } catch (e) { log.warn({ err: e.message }, 'config not read'); }
    await sleep(30000);
  }
}

async function start() {
  const miss = checkConfig();
  if (miss.length) { log.error('missing settings: ' + miss.join(', ')); process.exit(2); }
  if (!KEY) KEY = loadKey();
  await enrol();
  CFG.phone = await botNumber();

  const { state, saveCreds } = await useMultiFileAuthState(CFG.authDir);
  const { version } = await fetchLatestBaileysVersion().catch(() => ({ version: undefined }));
  const sock = makeWASocket({
    auth: state, version, logger: pino({ level: 'silent' }), browser: Browsers.ubuntu('Chrome'),
    markOnlineOnConnect: false, syncFullHistory: false, generateHighQualityLinkPreview: false,
    getMessage: async (key) => recent.get(key.id)?.message,
  });
  let open = false, askedCode = false, stopped = false, timer = null;

  sock.ev.on('creds.update', saveCreds);

  sock.ev.on('connection.update', async (u) => {
    if (u.qr && !state.creds.registered && CFG.phone && !askedCode) {
      askedCode = true;
      try {
        const code = await sock.requestPairingCode(CFG.phone);
        log.info('pairing code issued');
        await tellState({ state: 'pairing', code, phone: '+' + CFG.phone });
      } catch (e) { askedCode = false; log.warn({ err: e.message }, 'no pairing code yet'); }
    }
    if (u.connection === 'open') {
      open = true;
      log.info('linked and online');
      await tellState({ state: 'open', me: phoneOf(sock.user?.id) });
      drain().catch(() => {});
      sock.groupFetchAllParticipating().then((all) => tellGroups(groupList(all)))
        .catch((e) => log.warn({ err: e.message }, 'groups not read'));
    }
    if (u.connection === 'close') {
      open = false;
      const code = u.lastDisconnect?.error?.output?.statusCode;
      if (code === DisconnectReason.loggedOut) {
        log.error('WhatsApp unlinked this device');
        await tellState({ state: 'logged_out' });
        await rm(CFG.authDir, { recursive: true, force: true }).catch(() => {});
      } else {
        await tellState({ state: 'reconnecting', code: code ?? null });
      }
      if (!stopped) { stopped = true; clearInterval(timer); setTimeout(() => start().catch(die), code === DisconnectReason.loggedOut ? 15000 : 3000); }
    }
  });

  sock.ev.on('groups.update', (ups) => {
    const named = ups.filter((g) => g.id && g.subject);
    for (const g of named) groupNames.set(g.id, g.subject);
    if (named.length) tellGroups(groupList(named));
  });
  /* the number was added to a group */
  sock.ev.on('groups.upsert', (gs) => { tellGroups(groupList(gs)); });

  sock.ev.on('messages.upsert', async ({ messages, type }) => {
    if (type !== 'notify') return;                        // old history is not replayed into the system
    for (const m of messages) {
      try {
        const jid = m.key?.remoteJid;
        if (!jid || !isJidGroup(jid) || !m.message) continue;   // private chats stop here
        const { text, ctx } = textOf(m.message);
        if (!text.trim()) continue;
        remember(m);
        if (!groupNames.has(jid)) {
          try { groupNames.set(jid, (await sock.groupMetadata(jid)).subject || ''); } catch { groupNames.set(jid, ''); }
        }
        const who = m.key.participant || '';
        let phone = phoneOf(m.key.participantAlt) || phoneOf(who);
        if (!phone && who) {
          try { phone = phoneOf(await sock.signalRepository.lidMapping.getPNForLID(who)); } catch { /* unknown */ }
        }
        await handOver({
          group: jid, group_name: groupNames.get(jid) || '', id: m.key.id, from_me: !!m.key.fromMe,
          sender: who, sender_phone: m.key.fromMe ? phoneOf(sock.user?.id) : phone, sender_name: m.pushName || '',
          text: text.slice(0, 8000), quoted_id: ctx?.stanzaId || '',
          quoted_text: ctx?.quotedMessage ? textOf(ctx.quotedMessage).text.slice(0, 4000) : '',
          ts: Number(m.messageTimestamp) || Math.floor(Date.now() / 1000),
        });
      } catch (e) { log.warn({ err: e.message }, 'message skipped'); }
    }
  });

  /* ---------- posting what he approved ---------- */
  let busy = false;
  async function drain() {
    if (busy || !open) return;
    busy = true;
    try {
      const items = (await call('outbox')) || [];
      for (const it of items) {
        try {
          await sleep(1500 + Math.random() * 3000);        // never a burst
          const quoted = it.reply_to ? recent.get(it.reply_to) : undefined;
          const sent = await sock.sendMessage(it.group, { text: it.text }, quoted ? { quoted } : undefined);
          if (sent) remember(sent);
          await call('sent', { id: it.id, wa_msg_id: sent?.key?.id || '' });
          log.info({ id: it.id }, 'posted');
        } catch (e) {
          log.warn({ id: it.id, err: e.message }, 'could not post');
          await call('failed', { id: it.id, error: e.message }).catch(() => {});
        }
      }
    } catch (e) { log.warn({ err: e.message }, 'outbox not read'); }
    busy = false;
  }
  timer = setInterval(() => drain().catch(() => {}), 20000);
  wake = () => drain().catch(() => {});
}

/* The database pings the moment something is approved, so nothing waits
   for the 20-second sweep. The sweep stays as the safety net. */
let wake = () => {};
async function listenForPings() {
  if (!CFG.sbUrl || !CFG.anon) return;
  const { createClient } = await import('@supabase/supabase-js');
  const sb = createClient(CFG.sbUrl, CFG.anon, { auth: { persistSession: false } });
  sb.channel('aio').on('broadcast', { event: 'ping' }, (p) => {
    if (String(p?.payload?.kind || '').startsWith('wa.send')) wake();
  }).subscribe();
}

function die(e) { log.error({ err: e?.message }, 'relay stopped'); process.exit(1); }

if (process.argv.includes('--check')) {
  const miss = checkConfig();
  console.log(miss.length ? 'missing: ' + miss.join(', ') : 'settings look complete');
  process.exit(miss.length ? 2 : 0);
} else if (import.meta.url === 'file://' + process.argv[1]) {
  if (CFG.port) createServer((_, res) => { res.writeHead(200); res.end('ok'); }).listen(CFG.port);
  listenForPings().catch((e) => log.warn({ err: e.message }, 'no live pings, sweeping only'));
  start().catch(die);
}
