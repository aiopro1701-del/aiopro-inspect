/* bus — every event in the system arrives here the moment it happens.
   The database fires it on the same transaction that wrote the row, so
   nothing waits for a clock. */

const SB_URL = Deno.env.get("SUPABASE_URL")!;
const SB_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const BUS_SECRET = Deno.env.get("BUS_SECRET") ?? "";

const CAL_ID = Deno.env.get("GOOGLE_CALENDAR_ID") ?? "";
const SA_JSON = Deno.env.get("GOOGLE_SA_JSON") ?? "";

const TW_SID = Deno.env.get("TWILIO_SID") ?? "";
const TW_TOKEN = Deno.env.get("TWILIO_TOKEN") ?? "";
const TW_FROM = Deno.env.get("TWILIO_FROM") ?? "";
const TW_WA_FROM = Deno.env.get("TWILIO_WHATSAPP_FROM") ?? "";

/* ---------- small helpers ---------- */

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
  let j: unknown = null;
  try { j = t ? JSON.parse(t) : null; } catch { j = t; }
  if (!r.ok) throw new Error(`db ${r.status}: ${t.slice(0, 300)}`);
  return j as any;
}

function rpc(fn: string, args: Record<string, unknown>) {
  return db(`rpc/${fn}`, { method: "POST", body: JSON.stringify(args) });
}

async function note(eventId: number, status: string, msg: string) {
  await db(`events?id=eq.${eventId}`, {
    method: "PATCH",
    body: JSON.stringify({ status, last_error: msg.slice(0, 300) }),
  }).catch(() => {});
}

/* ---------- google calendar, signed with a service account ---------- */

function b64url(bytes: Uint8Array) {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function pemToDer(pem: string) {
  const body = pem.replace(/-----[^-]+-----/g, "").replace(/\s+/g, "");
  const raw = atob(body);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

let tokenCache: { token: string; until: number } | null = null;

async function googleToken(): Promise<string> {
  if (!SA_JSON) throw new Error("no GOOGLE_SA_JSON");
  if (tokenCache && tokenCache.until > Date.now() + 60_000) return tokenCache.token;

  const sa = JSON.parse(SA_JSON);
  const now = Math.floor(Date.now() / 1000);
  const header = b64url(new TextEncoder().encode(JSON.stringify({ alg: "RS256", typ: "JWT" })));
  const claim = b64url(new TextEncoder().encode(JSON.stringify({
    iss: sa.client_email,
    scope: "https://www.googleapis.com/auth/calendar",
    aud: "https://oauth2.googleapis.com/token",
    iat: now,
    exp: now + 3600,
  })));
  const signingInput = `${header}.${claim}`;

  const key = await crypto.subtle.importKey(
    "pkcs8",
    pemToDer(sa.private_key),
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = new Uint8Array(await crypto.subtle.sign(
    "RSASSA-PKCS1-v1_5", key, new TextEncoder().encode(signingInput),
  ));
  const jwt = `${signingInput}.${b64url(sig)}`;

  const r = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion: jwt,
    }),
  });
  const j = await r.json();
  if (!r.ok) throw new Error(`google token ${r.status}: ${JSON.stringify(j).slice(0, 200)}`);
  tokenCache = { token: j.access_token, until: Date.now() + (j.expires_in ?? 3600) * 1000 };
  return tokenCache.token;
}

async function cal(path: string, init: RequestInit = {}) {
  const tok = await googleToken();
  const r = await fetch(`https://www.googleapis.com/calendar/v3${path}`, {
    ...init,
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${tok}`, ...(init.headers ?? {}) },
  });
  if (r.status === 204) return null;
  const j = await r.json().catch(() => null);
  if (!r.ok) throw new Error(`calendar ${r.status}: ${JSON.stringify(j).slice(0, 250)}`);
  return j;
}

/* A job in the book becomes an entry in the calendar, and stays in step
   with it. The job is the truth; the calendar is the window onto it. */
async function mirrorJob(jobId: string) {
  if (!CAL_ID || !SA_JSON) return "calendar not wired yet";

  const rows = await db(`jobs?id=eq.${jobId}&select=*,people:assigned_to(name),customers:customer_id(first_name,last_name,phone_e164,address)`);
  const j = rows?.[0];
  if (!j) return "job gone";
  if (!j.scheduled_day) return "no day yet";

  const who = j.people?.name ?? "Unassigned";
  const cust = j.customer_name ||
    [j.customers?.first_name, j.customers?.last_name].filter(Boolean).join(" ") || "Customer";
  const addr = j.address || j.customers?.address || "";
  const phone = j.customer_phone || j.customers?.phone_e164 || "";
  const from = (j.window_from || "08:00").slice(0, 5);
  const to = (j.window_to || "").slice(0, 5) ||
    String(Number(from.slice(0, 2)) + 2).padStart(2, "0") + from.slice(2);

  const body = {
    summary: `${who} · ${cust}${j.title ? " — " + j.title : ""}`,
    location: addr,
    description: [
      `Technician: ${who}`,
      `Customer: ${cust}${phone ? " · " + phone : ""}`,
      j.source_company ? `Source: ${j.source_company}` : "",
      j.description ? `Note: ${j.description}` : "",
      `Job ${j.id}`,
    ].filter(Boolean).join("\n"),
    start: { dateTime: `${j.scheduled_day}T${from}:00`, timeZone: "America/Chicago" },
    end: { dateTime: `${j.scheduled_day}T${to}:00`, timeZone: "America/Chicago" },
  };

  let eventId = j.gcal_event_id as string | null;
  if (eventId) {
    try {
      await cal(`/calendars/${encodeURIComponent(CAL_ID)}/events/${eventId}`, {
        method: "PATCH", body: JSON.stringify(body),
      });
    } catch { eventId = null; }
  }
  if (!eventId) {
    const made = await cal(`/calendars/${encodeURIComponent(CAL_ID)}/events`, {
      method: "POST", body: JSON.stringify(body),
    });
    eventId = made.id;
  }

  await db(`jobs?id=eq.${jobId}`, {
    method: "PATCH",
    body: JSON.stringify({ gcal_event_id: eventId, gcal_synced_at: new Date().toISOString() }),
  });
  return `calendar ${eventId}`;
}

async function dropFromCalendar(eventId: string | null) {
  if (!eventId || !CAL_ID || !SA_JSON) return "nothing to drop";
  await cal(`/calendars/${encodeURIComponent(CAL_ID)}/events/${eventId}`, { method: "DELETE" })
    .catch(() => {});
  return "calendar entry removed";
}

/* ---------- telling people ---------- */

async function twilio(to: string, text: string, viaWhatsApp: boolean) {
  const from = viaWhatsApp ? TW_WA_FROM : TW_FROM;
  if (!TW_SID || !TW_TOKEN || !from) throw new Error("twilio not wired yet");
  const r = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${TW_SID}/Messages.json`, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      Authorization: "Basic " + btoa(`${TW_SID}:${TW_TOKEN}`),
    },
    body: new URLSearchParams({
      To: viaWhatsApp ? `whatsapp:${to}` : to,
      From: viaWhatsApp ? `whatsapp:${from}` : from,
      Body: text,
    }),
  });
  if (!r.ok) throw new Error(`twilio ${r.status}: ${(await r.text()).slice(0, 200)}`);
  return "sent";
}

/* Who hears about what. Office and owner hear everything; a technician
   hears only his own work. */
async function audience(kind: string) {
  const roles = kind.startsWith("call.") || kind === "job.booked"
    ? "role=in.(owner,office)"
    : "role=in.(owner,office)";
  const rows = await db(`people?${roles}&active=eq.true&select=id,name,phone_e164,role`);
  return (rows ?? []).filter((p: any) => p.phone_e164);
}

async function tell(kind: string, text: string) {
  const people = await audience(kind);
  if (!people.length) return "nobody to tell";
  const chan = TW_WA_FROM ? true : false;
  const out: string[] = [];
  for (const p of people) {
    try { await twilio(p.phone_e164, text, chan); out.push(p.name); }
    catch (e) { out.push(`${p.name}: ${(e as Error).message}`); }
  }
  return out.join(", ");
}

/* ---------- the messages themselves ---------- */

function money(n: unknown) {
  const v = Number(n ?? 0);
  return v ? `$${v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : "";
}

async function closingText(closingId: string) {
  const rows = await db(`closings?id=eq.${closingId}&select=*,people:tech_id(name)`);
  const c = rows?.[0];
  if (!c) return null;
  const parts = [
    `${c.people?.name ?? "Crew"} closed a job`,
    c.customer ? `Customer: ${c.customer}` : "",
    c.address ? `Address: ${c.address}` : "",
    `Collected: ${money(c.collected)}${c.method ? " " + c.method : ""}`,
    Number(c.amount2) ? `Second payment: ${money(c.amount2)} ${c.method2 ?? ""}` : "",
    Number(c.parts_amount) ? `Parts: ${money(c.parts_amount)} (${c.parts_paid_by ?? "company"})` : "",
    Number(c.tip) ? `Tip: ${money(c.tip)}` : "",
    c.status && c.status !== "closed" ? `Status: ${c.status}` : "",
    c.note ? `Note: ${c.note}` : "",
  ].filter(Boolean);
  return parts.join("\n");
}

async function jobText(jobId: string, lead: string) {
  const rows = await db(`jobs?id=eq.${jobId}&select=*,people:assigned_to(name)`);
  const j = rows?.[0];
  if (!j) return null;
  return [
    lead,
    j.customer_name ? `Customer: ${j.customer_name}` : "",
    j.customer_phone ? `Phone: ${j.customer_phone}` : "",
    j.address ? `Address: ${j.address}` : "",
    j.title ? `Job: ${j.title}` : "",
    j.scheduled_day ? `When: ${j.scheduled_day}${j.window_from ? " " + String(j.window_from).slice(0, 5) : ""}` : "",
    j.people?.name ? `Technician: ${j.people.name}` : "",
  ].filter(Boolean).join("\n");
}

async function callText(callId: string) {
  const rows = await db(`calls?id=eq.${callId}&select=*,customers:customer_id(first_name,last_name,address)`);
  const c = rows?.[0];
  if (!c) return null;
  const known = c.customers
    ? [c.customers.first_name, c.customers.last_name].filter(Boolean).join(" ")
    : "";
  return [
    known ? `Call from ${known}` : "Call from a new number",
    `Number: ${c.from_e164}`,
    c.customers?.address ? `On file: ${c.customers.address}` : "",
    c.mood ? `Sounds: ${c.mood}${c.urgency ? ` (urgency ${c.urgency})` : ""}` : "",
    c.summary ? `\n${c.summary}` : "",
  ].filter(Boolean).join("\n");
}

/* ---------- the switchboard ---------- */

async function handle(kind: string, rowId: string, payload: any): Promise<string> {
  switch (kind) {
    case "job.booked": {
      const done: string[] = [];
      done.push(await mirrorJob(rowId).catch((e) => `calendar failed: ${e.message}`));
      if (payload?.origin === "crew" || payload?.needs_review) {
        const t = await jobText(rowId, "A job the crew booked — needs your eye");
        if (t) done.push(await tell(kind, t).catch((e) => `telling failed: ${e.message}`));
      }
      return done.join(" | ");
    }
    case "job.changed":
      return await mirrorJob(rowId);
    case "job.cancelled":
      return await dropFromCalendar(payload?.gcal_event_id ?? null);
    case "message.out": {
      /* The crew write in the app; the text leaves from the business number,
         so the office keeps one thread per customer. */
      const r = await fetch(`${SB_URL}/functions/v1/quo?op=send`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-aio-secret": BUS_SECRET,
          Authorization: `Bearer ${SB_KEY}`,
        },
        body: JSON.stringify({ to: payload?.to, body: payload?.body }),
      });
      const j = await r.json().catch(() => null);
      if (!r.ok || !j?.ok) throw new Error(j?.error ?? `quo send ${r.status}`);
      const sid = j.result?.id;
      if (sid) {
        await db(`messages?id=eq.${rowId}`, {
          method: "PATCH", body: JSON.stringify({ provider_sid: sid }),
        }).catch(() => {});
      }
      return `text sent${payload?.by ? " by " + payload.by : ""}`;
    }
    case "closing.filed":
    case "closing.changed": {
      const t = await closingText(rowId);
      if (!t) return "closing gone";
      return await tell(kind, t);
    }
    case "call.in":
    case "call.read": {
      const t = await callText(rowId);
      if (!t) return "call gone";
      return await tell(kind, t);
    }
    case "call.recorded":
      return "recording noted";
    default:
      return `nothing listens for ${kind}`;
  }
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return new Response("post only", { status: 405 });
  if (BUS_SECRET && req.headers.get("x-aio-secret") !== BUS_SECRET) {
    return new Response("no", { status: 401 });
  }
  let body: any;
  try { body = await req.json(); } catch { return new Response("bad json", { status: 400 }); }

  const { event_id, kind, row_id, payload } = body ?? {};
  if (!kind) return new Response("no kind", { status: 400 });

  try {
    const result = await handle(kind, row_id, payload ?? {});
    if (event_id) await note(event_id, "done", result);
    return new Response(JSON.stringify({ ok: true, result }), {
      headers: { "Content-Type": "application/json" },
    });
  } catch (e) {
    const msg = (e as Error).message ?? String(e);
    if (event_id) await note(event_id, "failed", msg);
    return new Response(JSON.stringify({ ok: false, error: msg }), {
      status: 500, headers: { "Content-Type": "application/json" },
    });
  }
});
