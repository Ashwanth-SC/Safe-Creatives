// ============================================================================
// sensory-callback — "Price your home" call-back request from sensoryspaces.life
// ============================================================================
//
// The public price builder posts the customer's rooms, appliances, software plan
// and contact details here. The function:
//
//   1. drops bots (honeypot + a small per-IP rate limit),
//   2. validates the input and RECOMPUTES every price on the server from the
//      published rate card (nothing the browser says about money is trusted),
//   3. emails the full BOQ, pricing and customer details to the Sensory Spaces
//      inbox via Resend, with reply-to set to the customer.
//
// Nothing is stored in the database; the email is the record.
//
// Env: RESEND_API_KEY (required), SENSORY_LEAD_TO (default ashwanth@sensoryspaces.life),
//      LEAD_FROM_EMAIL / INVOICE_FROM_EMAIL (sender), SITE_ORIGIN (extra allowed origins).
//
// Deploy:  supabase functions deploy sensory-callback --no-verify-jwt
// ============================================================================

const RATE = {
  pkg: 59999,      // per room: 1 panel (speaker), mic, IR motion sensor, 4 relays, 2 IR blasters, local software, installation
  onoff: 5999,     // each on/off appliance beyond 4 in a room
  remote: 9999,    // each remote-controlled product beyond 2 in a room
  incOnOff: 4,
  incRemote: 2,
  gst: 0.18,
  advance: 0.8,
};
const PLANS: Record<string, { name: string; sub: boolean }> = {
  basic: { name: "Basic — in-house, local control (no app)", sub: false },
  app: { name: "+ App — app and home control over Wi-Fi", sub: true },
  ai: { name: "+ AI — AI assistant in each room", sub: true },
};
const CATS = ["onoff", "remote", "wifi"] as const;
type Cat = typeof CATS[number];
const CAT_LABEL: Record<Cat, string> = { onoff: "On/off", remote: "Remote-controlled", wifi: "Wi-Fi" };

function corsHeadersFor(req: Request): Record<string, string> {
  const configured = (Deno.env.get("SITE_ORIGIN") ?? "")
    .split(",").map((v) => v.trim()).filter(Boolean);
  const origin = req.headers.get("Origin") ?? "";
  const ok =
    configured.includes(origin) ||
    /^https:\/\/(www\.)?sensoryspaces\.life$/.test(origin) ||
    /^https:\/\/([a-z0-9-]+\.)?sensory-spaces-demo\.pages\.dev$/.test(origin) ||
    /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin);
  return {
    "Access-Control-Allow-Origin": ok ? origin : "https://sensoryspaces.life",
    "Access-Control-Allow-Headers": "authorization, content-type, apikey, x-client-info",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    Vary: "Origin",
  };
}

// Best-effort, per isolate.
const hits = new Map<string, number[]>();
function limited(ip: string): boolean {
  const now = Date.now();
  const recent = (hits.get(ip) ?? []).filter((t) => now - t < 10 * 60_000);
  recent.push(now);
  hits.set(ip, recent);
  return recent.length > 5;
}

const str = (v: unknown, max: number) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max);
const int = (v: unknown, lo: number, hi: number) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : lo;
};
const inr = (n: number) => "₹" + Math.round(n).toLocaleString("en-IN");
const esc = (v: unknown) =>
  String(v ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

interface Appliance { cat: Cat; name: string; qty: number }
interface Room { name: string; items: Appliance[] }

function parseRooms(raw: unknown): Room[] | null {
  if (!Array.isArray(raw) || raw.length < 1 || raw.length > 12) return null;
  const rooms: Room[] = [];
  for (const r of raw) {
    const name = str((r as Record<string, unknown>)?.name, 40) || "Room";
    const itemsRaw = (r as Record<string, unknown>)?.items;
    if (!Array.isArray(itemsRaw) || itemsRaw.length > 60) return null;
    const items: Appliance[] = [];
    for (const it of itemsRaw) {
      const o = it as Record<string, unknown>;
      const cat = String(o?.cat) as Cat;
      if (!CATS.includes(cat)) return null;
      const qty = int(o?.qty, 1, 20);
      items.push({ cat, name: str(o?.name, 40) || CAT_LABEL[cat], qty });
    }
    rooms.push({ name, items });
  }
  return rooms;
}

function price(rooms: Room[]) {
  const perRoom = rooms.map((r) => {
    const count = (c: Cat) => r.items.filter((i) => i.cat === c).reduce((s, i) => s + i.qty, 0);
    const onoff = count("onoff"), remote = count("remote"), wifi = count("wifi");
    const xo = Math.max(0, onoff - RATE.incOnOff), xr = Math.max(0, remote - RATE.incRemote);
    const total = RATE.pkg + xo * RATE.onoff + xr * RATE.remote;
    return { onoff, remote, wifi, xo, xr, total };
  });
  const sub = perRoom.reduce((s, r) => s + r.total, 0);
  const gst = sub * RATE.gst;
  const total = sub + gst;
  const advance = Math.round(total * RATE.advance);
  return { perRoom, sub, gst, total, advance, balance: Math.round(total) - advance };
}

Deno.serve(async (req) => {
  const cors = corsHeadersFor(req);
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const ip = req.headers.get("cf-connecting-ip") ?? req.headers.get("x-forwarded-for") ?? "?";
  if (limited(ip)) return json({ error: "Too many requests. Please call us instead." }, 429);

  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return json({ error: "Invalid request." }, 400); }
  if (body.botcheck) return json({ ok: true, ref: "SS-OK" });

  const c = (body.customer ?? {}) as Record<string, unknown>;
  const customer = {
    name: str(c.name, 80),
    phone: str(c.phone, 20),
    email: str(c.email, 120),
    address: str(c.address, 300),
    city: str(c.city, 60),
    pin: str(c.pin, 6),
    stage: str(c.stage, 40),
    callTime: str(c.callTime, 40),
    notes: str(c.notes, 600),
  };
  if (customer.name.length < 2) return json({ error: "Please enter your name." }, 400);
  if (!/^(\+?91[\s-]?)?[6-9]\d{9}$/.test(customer.phone.replace(/[\s-]/g, ""))) {
    return json({ error: "Please enter a valid 10-digit mobile number." }, 400);
  }
  if (customer.email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(customer.email)) {
    return json({ error: "Please enter a valid email address." }, 400);
  }
  if (customer.pin && !/^[1-9]\d{5}$/.test(customer.pin)) return json({ error: "Please enter a valid PIN code." }, 400);

  const rooms = parseRooms(body.rooms);
  if (!rooms) return json({ error: "Please add at least one room." }, 400);
  const planKey = PLANS[String(body.software)] ? String(body.software) : "basic";
  const plan = PLANS[planKey];
  const p = price(rooms);

  const d = new Date();
  const ref = `SS-${String(d.getUTCFullYear()).slice(2)}${String(d.getUTCMonth() + 1).padStart(2, "0")}${String(d.getUTCDate()).padStart(2, "0")}-` +
    Math.random().toString(36).slice(2, 6).toUpperCase();

  const apiKey = Deno.env.get("RESEND_API_KEY");
  if (!apiKey) {
    console.error("RESEND_API_KEY not set");
    return json({ error: "We couldn't send your request right now. Please call us." }, 503);
  }
  const to = (Deno.env.get("SENSORY_LEAD_TO") ?? "ashwanth@sensoryspaces.life").split(",").map((s) => s.trim()).filter(Boolean);
  const from = Deno.env.get("LEAD_FROM_EMAIL") ?? Deno.env.get("INVOICE_FROM_EMAIL") ?? "Safe Creatives <noreply@safecreatives.com>";

  // ---------- email ----------
  const td = 'style="padding:6px 10px;border-bottom:1px solid #eee;font-size:13px;vertical-align:top;"';
  const tdr = 'style="padding:6px 10px;border-bottom:1px solid #eee;font-size:13px;text-align:right;white-space:nowrap;vertical-align:top;"';
  const row = (l: string, v: unknown) =>
    `<tr><td style="padding:4px 16px 4px 0;color:#777;font-size:13px;white-space:nowrap;">${l}</td><td style="padding:4px 0;font-size:14px;font-weight:600;">${esc(v || "—")}</td></tr>`;

  let boq = "";
  rooms.forEach((r, i) => {
    const pr = p.perRoom[i];
    boq += `<tr><td colspan="4" style="padding:14px 10px 6px;font-weight:700;color:#0C4444;font-size:14px;">${i + 1}. ${esc(r.name)} — ${inr(pr.total)}</td></tr>`;
    for (const cat of CATS) {
      const list = r.items.filter((x) => x.cat === cat);
      if (list.length) {
        boq += `<tr><td ${td} colspan="4"><span style="color:#6F222A;">${CAT_LABEL[cat]}:</span> ${list.map((x) => `${esc(x.name)} × ${x.qty}`).join(", ")}</td></tr>`;
      }
    }
    boq += `<tr><td ${td}>Room package (panel with speaker, mic, IR motion sensor, 4 relays, 2 IR blasters, software, installation)</td><td ${tdr}>1</td><td ${tdr}>${inr(RATE.pkg)}</td><td ${tdr}>${inr(RATE.pkg)}</td></tr>`;
    if (pr.xo) boq += `<tr><td ${td}>Additional on/off appliance (relay) — ${pr.onoff} in room, 4 included</td><td ${tdr}>${pr.xo}</td><td ${tdr}>${inr(RATE.onoff)}</td><td ${tdr}>${inr(pr.xo * RATE.onoff)}</td></tr>`;
    if (pr.xr) boq += `<tr><td ${td}>Additional remote-controlled product (IR) — ${pr.remote} in room, 2 included</td><td ${tdr}>${pr.xr}</td><td ${tdr}>${inr(RATE.remote)}</td><td ${tdr}>${inr(pr.xr * RATE.remote)}</td></tr>`;
    if (pr.wifi) boq += `<tr><td ${td}>Wi-Fi product integration</td><td ${tdr}>${pr.wifi}</td><td ${tdr}>Free</td><td ${tdr}>Free</td></tr>`;
  });

  const html = `
  <div style="font-family:Arial,Helvetica,sans-serif;color:#171717;max-width:680px;">
    <p style="font-size:12px;letter-spacing:.14em;color:#6f222a;margin:0 0 6px;">SENSORY SPACES · CALL-BACK REQUEST</p>
    <h2 style="margin:0 0 4px;font-size:22px;">${esc(customer.name)} — ${inr(p.total)} incl. GST</h2>
    <p style="margin:0 0 18px;color:#777;font-size:13px;">Ref ${ref} · ${rooms.length} room${rooms.length > 1 ? "s" : ""} · ${esc(plan.name)}</p>
    <table style="border-collapse:collapse;margin-bottom:18px;">
      ${row("Name", customer.name)}${row("Phone", customer.phone)}${row("Email", customer.email)}
      ${row("Address", customer.address)}${row("City / PIN", [customer.city, customer.pin].filter(Boolean).join(" "))}
      ${row("Home", customer.stage)}${row("Best time to call", customer.callTime)}${row("Notes", customer.notes)}
    </table>
    <table style="border-collapse:collapse;width:100%;">
      <tr style="background:#0C4444;color:#fff;"><th style="padding:8px 10px;text-align:left;font-size:12px;">Item</th><th style="padding:8px 10px;text-align:right;font-size:12px;">Qty</th><th style="padding:8px 10px;text-align:right;font-size:12px;">Rate</th><th style="padding:8px 10px;text-align:right;font-size:12px;">Amount</th></tr>
      ${boq}
      <tr><td ${td} colspan="3"><b>Subtotal</b></td><td ${tdr}><b>${inr(p.sub)}</b></td></tr>
      <tr><td ${td} colspan="3">GST 18%</td><td ${tdr}>${inr(p.gst)}</td></tr>
      <tr><td ${td} colspan="3"><b>Total</b></td><td ${tdr}><b>${inr(p.total)}</b></td></tr>
      <tr><td ${td} colspan="3">80% after consultation</td><td ${tdr}>${inr(p.advance)}</td></tr>
      <tr><td ${td} colspan="3">Balance at delivery</td><td ${tdr}>${inr(p.balance)}</td></tr>
      <tr><td ${td} colspan="3">Software: ${esc(plan.name)}</td><td ${tdr}>${plan.sub ? "Subscription (to quote)" : "Included"}</td></tr>
    </table>
    <p style="margin:16px 0 0;color:#888;font-size:12px;">Prices recomputed on the server from the published rate card. Reply to this email to reach the customer${customer.email ? "" : " (no email given — call them)"}.</p>
  </div>`;

  const payload: Record<string, unknown> = {
    from, to,
    subject: `Call-back: ${customer.name}, ${rooms.length} room${rooms.length > 1 ? "s" : ""}, ${inr(p.total)} — ${ref}`,
    html,
  };
  if (customer.email) payload.reply_to = customer.email;

  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    console.error("Resend failed", res.status, await res.text());
    return json({ error: "We couldn't send your request right now. Please call or WhatsApp us." }, 502);
  }
  console.log("Sensory call-back", ref, "sent");
  return json({ ok: true, ref, total: Math.round(p.total) });
});
