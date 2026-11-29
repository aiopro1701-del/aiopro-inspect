/* quo — the phone system's end of the wire.
   Three jobs: prove the key works, send a text from the business number,
   and take in everything Quo tells us the moment it happens. */

const SB_URL = Deno.env.get("SUPABASE_URL")!;
const SB_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const BUS_SECRET = Deno.env.get("BUS_SECRET") ?? "";
const QUO_KEY = Deno.env.get("QUO_API_KEY") ?? "";
const QUO_VER = Deno.env.get("QUO_API_VERSION") ?? "2026-03-30";

const HOSTS = ["https://api.quo.com/v1", "https://api.openphone.com/v1"];
let goodHost: string | null = null;

async function quo(path: string, init: RequestInit = {}) {
  if (!QUO_KEY) throw new Error("no QUO_API_KEY");
  const tries = goodHost ? [goodHost] : HOSTS;
  let last = "";
  for (const base of tries) {
    try {
      const r = await fetch(base + path, {
        ...init,
        headers: {
          "Content-Type": "application/json",
          Authorization: QUO_KEY,
          "Quo-Api-Version": QUO_VER,
          ...(init.headers ?? {}),
        },
      });
      const text = await r.text();
      let body: any = null;
      try { body = text ? JSON.parse(text) : null; } catch { body = text; }
      if (r.status === 404 && !goodHost && base !== tries[tries.length - 1]) { last = "404"; continue; }
      if (!r.ok) throw new Error(`quo ${r.status}: ${String(text).slice(0, 250)}`);
      goodHost = base;
      return body;
    } catch (e) {
      last = (e as Error).message;
      if (base === tries[tries.length - 1]) throw new Error(last);
    }
  }
  throw new Error(last || "quo unreachable");
}

async function db(path: string, init: RequestInit = {}) {
  const r = await fetch(`${SB_URL}/rest/v1/${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      apikey: SB_KEY,
      Authorization: `Bearer ${SB_KEY}`,
      Prefer: "return=representation",
      ...(init.headers ?? {}),
    },
  });
  const t = await r.text();
  let j: any = null;
  try { j = t ? JSON.parse(t) : null; } catch { j = t; }
  if (!r.ok) throw new Error(`db ${r.status}: ${t.slice(0, 250)}`);
  return j;
}

function rpc(fn: string, args: Record<string, unknown>) {
  return db(`rpc/${fn}`, { method: "POST", body: JSON.stringify(args) });
}

async function cfg(key: string): Promise<string | null> {
  const rows = await db(`config?key=eq.${encodeURIComponent(key)}&select=value`);
  return rows?.[0]?.value ?? null;
}

async function setCfg(key: string, value: string) {
  await db("config", {
    method: "POST",
    headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
    body: JSON.stringify([{ key, value }]),
  });
}

async function brandId(): Promise<string | null> {
  const rows = await db("brands?select=id&order=id.asc&limit=1");
  return rows?.[0]?.id ?? null;
}

/* ---------- the three jobs ---------- */

/* Which numbers does this workspace own, and which one is the business line. */
async function probe() {
  const list = await quo("/phone-numbers?maxResults=50");
  const items = (list?.data ?? list ?? []).map((p: any) => ({
    id: p.id, number: p.number ?? p.phoneNumber, name: p.name,
  }));
  if (items.length === 1) {
    await setCfg("quo_phone_id", items[0].id);
    await setCfg("business_phone", items[0].number);
  }
  return { host: goodHost, count: items.length, numbers: items };
}

async function sendText(to: string, body: string) {
  const from = await cfg("quo_phone_id");
  if (!from) throw new Error("no quo_phone_id in config — run probe first");
  const out = await quo("/messages", {
    method: "POST",
    body: JSON.stringify({ from, to: [to], content: body }),
  });
  return out?.data ?? out;
}

/* Everything Quo sees arrives here. A call is logged the moment it rings;
   the transcript and the summary catch up a minute later and land on the
   same row. */
async function inbound(evt: any) {
  const type: string = evt?.type ?? "";
  const o: any = evt?.data?.object ?? evt?.data ?? {};
  const bid = await brandId();

  if (type === "message.received" || type === "message.delivered") {
    const dir = o.direction === "outgoing" ? "outgoing" : "incoming";
    const existing = await db(`messages?provider_sid=eq.${encodeURIComponent(o.id ?? "")}&select=id`);
    if (existing?.length) return `already have ${o.id}`;
    await db("messages", {
      method: "POST",
      body: JSON.stringify([{
        brand_id: bid, channel: "sms", provider_sid: o.id, direction: dir,
        from_e164: o.from, to_e164: Array.isArray(o.to) ? o.to[0] : o.to,
        body: o.text ?? o.body ?? o.content ?? "",
        media: o.media ?? null,
        sent_at: o.createdAt ?? new Date().toISOString(),
        raw: o,
      }]),
    });
    return `message ${o.id}`;
  }

  if (type.startsWith("call.")) {
    const sid = o.id ?? o.callId;
    if (!sid) return "call with no id";
    const rows = await db(`calls?provider_sid=eq.${encodeURIComponent(sid)}&select=id`);
    const patch: Record<string, unknown> = { raw: o };

    if (type === "call.ringing" || type === "call.answered") {
      patch.direction = o.direction ?? "incoming";
      patch.from_e164 = o.from;
      patch.to_e164 = Array.isArray(o.to) ? o.to[0] : o.to;
      patch.started_at = o.createdAt ?? new Date().toISOString();
      patch.answered = type === "call.answered";
    }
    if (type === "call.completed" || type === "call.ended") {
      patch.ended_at = o.completedAt ?? new Date().toISOString();
      if (o.duration != null) patch.duration_s = o.duration;
    }
    if (type === "call.missed") patch.answered = false;
    if (type === "call.recording.completed") {
      const rec = Array.isArray(o.media) ? o.media[0] : o.recording ?? o;
      if (rec?.url) patch.recording_url = rec.url;
      if (rec?.id) patch.recording_sid = rec.id;
    }
    if (type === "call.transcript.completed") {
      const lines = (o.dialogue ?? []).map((d: any) =>
        `${d.identifier ?? d.userId ?? "?"}: ${d.content ?? ""}`).join("\n");
      if (lines) patch.transcript = lines;
    }
    if (type === "call.summary.completed") {
      const s = o.summary;
      patch.summary = Array.isArray(s) ? s.join("\n") : (s ?? o.nextSteps ?? null);
    }

    if (rows?.length) {
      await db(`calls?id=eq.${rows[0].id}`, { method: "PATCH", body: JSON.stringify(patch) });
      return `call ${sid} updated (${type})`;
    }
    await db("calls", {
      method: "POST",
      body: JSON.stringify([{ brand_id: bid, provider: "quo", provider_sid: sid, ...patch }]),
    });
    return `call ${sid} logged (${type})`;
  }

  return `nothing listens for ${type}`;
}

Deno.serve(async (req) => {
  const url = new URL(req.url);
  const op = url.searchParams.get("op");

  /* The two operations we call ourselves are behind the shared secret.
     The webhook is not: Quo does not know it. */
  if (op) {
    if (BUS_SECRET && req.headers.get("x-aio-secret") !== BUS_SECRET) {
      return new Response("no", { status: 401 });
    }
    try {
      if (op === "probe") {
        return Response.json({ ok: true, result: await probe() });
      }
      if (op === "send") {
        const b = await req.json();
        return Response.json({ ok: true, result: await sendText(b.to, b.body) });
      }
      return new Response("unknown op", { status: 400 });
    } catch (e) {
      return Response.json({ ok: false, error: (e as Error).message }, { status: 500 });
    }
  }

  if (req.method !== "POST") return new Response("post only", { status: 405 });
  let evt: any;
  try { evt = await req.json(); } catch { return new Response("bad json", { status: 400 }); }
  try {
    const result = await inbound(evt);
    return Response.json({ ok: true, result });
  } catch (e) {
    return Response.json({ ok: false, error: (e as Error).message }, { status: 500 });
  }
});
