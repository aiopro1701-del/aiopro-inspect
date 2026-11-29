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

async function admin(op: string, args: Record<string, unknown> = {}) {
  const r = await fetch(`${SB_URL}/rest/v1/rpc/v2_admin`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      apikey: SB_KEY,
      Authorization: `Bearer ${SB_KEY}`,
    },
    body: JSON.stringify({ p_secret: BUS_SECRET, p_op: op, p_args: args }),
  });
  const t = await r.text();
  let j: any = null;
  try { j = t ? JSON.parse(t) : null; } catch { j = t; }
  if (!r.ok) throw new Error(`admin ${op} ${r.status}: ${String(t).slice(0, 200)}`);
  return j;
}

const cfg = (key: string) => admin("cfg_get", { key });
const setCfg = (key: string, value: string) => admin("cfg_set", { key, value });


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

  if (type === "message.received" || type === "message.delivered") {
    const res = await admin("msg_in", {
      sid: o.id,
      direction: o.direction === "outgoing" ? "outgoing" : "incoming",
      from: o.from,
      to: Array.isArray(o.to) ? o.to[0] : o.to,
      body: o.text ?? o.body ?? o.content ?? "",
      media: o.media ?? null,
      at: o.createdAt ?? new Date().toISOString(),
      raw: o,
    });
    return res?.skipped ? `already have ${o.id}` : `message ${o.id}`;
  }

  if (type.startsWith("call.")) {
    const sid = o.id ?? o.callId;
    if (!sid) return "call with no id";
    const patch: Record<string, unknown> = { sid, raw: o };

    if (type === "call.ringing" || type === "call.answered") {
      patch.direction = o.direction ?? "incoming";
      patch.from = o.from;
      patch.to = Array.isArray(o.to) ? o.to[0] : o.to;
      patch.started_at = o.createdAt ?? new Date().toISOString();
      patch.answered = type === "call.answered";
    }
    if (type === "call.completed" || type === "call.ended") {
      patch.ended_at = o.completedAt ?? new Date().toISOString();
      if (o.duration != null) patch.duration = o.duration;
    }
    if (type === "call.missed") patch.answered = false;
    if (type === "call.recording.completed") {
      const rec = Array.isArray(o.media) ? o.media[0] : (o.recording ?? o);
      if (rec?.url) patch.recording_url = rec.url;
      if (rec?.id) patch.recording_sid = rec.id;
    }
    if (type === "call.transcript.completed") {
      const lines = (o.dialogue ?? []).map((d: any) =>
        `${d.identifier ?? d.userId ?? "?"}: ${d.content ?? ""}`).join("\n");
      if (lines) patch.transcript = lines;
    }
    if (type === "call.summary.completed") {
      const sm = o.summary;
      patch.summary = Array.isArray(sm) ? sm.join("\n") : (sm ?? o.nextSteps ?? null);
    }

    await admin("call_upsert", patch);
    return `call ${sid} (${type})`;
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
