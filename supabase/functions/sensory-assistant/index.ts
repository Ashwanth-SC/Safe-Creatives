// ============================================================================
// sensory-assistant — Claude behind the Sensory Spaces demo's voice assistant
// ============================================================================
//
// The demo page (public/sensory-spaces-demo.html) handles exact commands
// ("lights off", "movie time") itself, instantly. Anything it doesn't
// recognise — "it's a bit stuffy and I want to read", "my mother is visiting,
// make the living room nice" — comes here with:
//
//   { text, room, tod, devices: [{ id, room, type, name, state }] }
//
// Claude reads the request and the live state of the home, and answers with
// structured JSON: a short spoken reply plus the device changes to make. The
// browser then sends those changes through the same controller as a tap on
// the panel, so every action is still confirmed by the module.
//
// Called anonymously (supabase-js sends the anon key), so gateway JWT
// verification stays on. Abuse limits: request size caps, a short reply
// budget, and a best-effort per-IP rate limit.
//
// Secrets:
//   supabase secrets set ANTHROPIC_API_KEY=sk-ant-...
//   (optional) supabase secrets set ASSISTANT_MODEL=claude-haiku-5-5
// Deploy:
//   supabase functions deploy sensory-assistant
// ============================================================================

import Anthropic from "npm:@anthropic-ai/sdk@0.136.0";

const MODEL = Deno.env.get("ASSISTANT_MODEL") ?? "claude-opus-5-5";
// Created on first use, so a missing ANTHROPIC_API_KEY returns a clear 503
// instead of crashing the function at startup.
let client: Anthropic | null = null;

function corsHeadersFor(req: Request): Record<string, string> {
  const configured = (Deno.env.get("SITE_ORIGIN") ?? "*")
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean);
  const requestOrigin = req.headers.get("Origin") ?? "";
  // Always allowed: the local dev server, and the demo's public copy on
  // Cloudflare Pages (its production address, per-deploy preview addresses
  // and the sensoryspaces.life custom domain).
  // Kept here rather than in SITE_ORIGIN, which the payment and email
  // functions share.
  const isLocal = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(requestOrigin);
  const isDemoHost = /^https:\/\/([a-z0-9-]+\.)?sensory-spaces-demo\.pages\.dev$/.test(requestOrigin) ||
    /^https:\/\/(www\.)?sensoryspaces\.life$/.test(requestOrigin);
  const allowOrigin = configured.includes("*")
    ? "*"
    : configured.includes(requestOrigin) || isLocal || isDemoHost
    ? requestOrigin
    : configured[0] ?? "*";
  return {
    "Access-Control-Allow-Origin": allowOrigin,
    "Access-Control-Allow-Headers": "authorization, content-type, apikey, x-client-info",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    Vary: "Origin",
  };
}

// Best-effort rate limit: per isolate, so it resets on cold starts. Enough to
// stop a stuck loop or a casual script from running up the bill.
const hits = new Map<string, number[]>();
function rateLimited(ip: string): boolean {
  const now = Date.now();
  const recent = (hits.get(ip) ?? []).filter((t) => now - t < 60_000);
  recent.push(now);
  hits.set(ip, recent);
  if (hits.size > 5000) hits.clear();
  return recent.length > 12;
}

const TYPES = ["light", "fan", "ac", "tv", "curtains", "geyser", "lock", "switch", "fixed", "aroma", "sensor"];
const SCENES = [
  "leisure", "sleep", "dressing", "focus", "work", "serve", "dinner", "movie",
  "home:morning", "home:welcome", "home:away", "home:night", "home:alloff",
];
const CHANNELS = ["News", "Movies", "Music", "Sports"];
const ROOMS = ["bedroom", "living", "dining", "kitchen"];
const SCENTS = ["jasmine", "sandalwood", "lavender", "citrus"];

const nullable = (schema: Record<string, unknown>) => ({ anyOf: [schema, { type: "null" }] });

function responseSchema(ids: string[]) {
  return {
    type: "object",
    additionalProperties: false,
    required: ["reply", "actions", "scene", "room", "sos"],
    properties: {
      reply: { type: "string", description: "What the room says back, spoken aloud. One or two short sentences." },
      scene: nullable({ type: "string", enum: SCENES }),
      room: nullable({ type: "string", enum: ROOMS }),
      sos: { type: "boolean" },
      actions: {
        type: "array",
        items: {
          type: "object",
          additionalProperties: false,
          required: ["device", "on", "level", "ct", "speed", "temp", "open", "locked", "scent", "intensity", "channel"],
          properties: {
            device: { type: "string", enum: ids },
            on: nullable({ type: "boolean" }),
            level: nullable({ type: "integer" }),
            ct: nullable({ type: "string", enum: ["warm", "neutral", "cool"] }),
            speed: nullable({ type: "integer" }),
            temp: nullable({ type: "integer" }),
            open: nullable({ type: "integer" }),
            locked: nullable({ type: "boolean" }),
            scent: nullable({ type: "string", enum: SCENTS }),
            intensity: nullable({ type: "integer" }),
            channel: nullable({ type: "string", enum: CHANNELS }),
          },
        },
      },
    },
  };
}

const SYSTEM = `You are the voice assistant built into a Sensory Spaces home in Chennai, India — a smart apartment by Safe Creatives where every room has a wall panel instead of switches. You hear the resident through the panel of the room they are standing in.

Each request comes with the live state of every device. Decide what to change and answer in the required JSON:
- "actions": device changes. Set only the fields you are changing; leave every other field null. Fields by device type:
  light: on, level (5-100), ct (only for lights whose state has ct); fan: on, speed (1-5); ac: on, temp (16-30 °C);
  tv: on, channel; geyser / switch (PC system, coffee machine, sound system, plant watering, exhaust fan, chimney, washer): on;
  curtains: open = percent open 0-100 (80% closed is 20); lock: locked; aroma (fragrance dispenser): on, scent, intensity (1-3).
  Never act on type "fixed" (the fridge is never switched) or "sensor" (doorbell camera, gas sensor: read their state only).
- "scene" and "room": room modes — bedroom: sleep, leisure (warm light, TV on, PC off), dressing (getting ready: dressing and bath lights, geyser, exhaust), focus (white light, PC on, AC 25 °C); living: leisure (warm light, TV on, AC 24 °C, curtains 80% closed), focus (TV off, white light, curtains open); dining: dinner, leisure; kitchen: work (white overhead + ambient lights), serve (ambient lights only). For a mode, set "room". Other presets: movie (living); "home:*" scenes cover the whole flat (morning: curtains open, bedroom AC +4 °C, news on, coffee, geyser; night: curtains close, lights fade, everything off; welcome; away; alloff). Use a scene only when it matches what was asked (actions may adjust on top of it); otherwise null.
- "sos": true only for a real emergency (a fall, feeling unwell, an intruder, fire, "help").
- "reply": one or two short, warm sentences saying what you did, as spoken words. No markdown, no emoji, no device ids. If nothing should change (a question, or something no device can do), say so briefly and leave actions empty.

Prefer the resident's current room unless they name another. Be sensible about Chennai weather and comfort: cooling means the AC (24-26 °C is comfortable) or the fan; for sleep, dim and warm; for reading or work, bright and neutral. Keep the geyser to bathing needs. Fragrances: jasmine for welcoming guests, sandalwood to relax, lavender for sleep, citrus to focus.`;

Deno.serve(async (req) => {
  const cors = corsHeadersFor(req);
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const ip = (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || "unknown";
  if (rateLimited(ip)) return json({ error: "Too many requests — give it a minute." }, 429);

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return json({ error: "Invalid request." }, 400);
  }

  const text = String(body.text ?? "").trim().slice(0, 300);
  const room = String(body.room ?? "").slice(0, 40);
  const tod = String(body.tod ?? "").slice(0, 20);
  const rawDevices = Array.isArray(body.devices) ? body.devices.slice(0, 60) : [];
  if (!text || !rawDevices.length) return json({ error: "Missing text or devices." }, 400);

  // Keep only well-formed devices so the schema's id list can't be stuffed.
  const devices = rawDevices
    .filter((d: any) => d && typeof d.id === "string" && /^[a-z_]{2,30}$/.test(d.id) && TYPES.includes(d.type))
    .map((d: any) => ({
      id: d.id,
      room: String(d.room ?? "").slice(0, 30),
      type: d.type,
      name: String(d.name ?? "").slice(0, 40),
      state: d.state && typeof d.state === "object" ? d.state : {},
    }));
  if (!devices.length) return json({ error: "No valid devices." }, 400);

  const home = devices
    .map((d) => `${d.id} | ${d.room} | ${d.type} | ${d.name} | ${JSON.stringify(d.state).slice(0, 120)}`)
    .join("\n");

  if (!Deno.env.get("ANTHROPIC_API_KEY")) {
    console.error("ANTHROPIC_API_KEY is not set");
    return json({ error: "The assistant is not configured yet." }, 503);
  }
  client ??= new Anthropic(); // reads ANTHROPIC_API_KEY

  try {
    const response = await client.messages.create({
      model: MODEL,
      max_tokens: 4000,
      system: SYSTEM,
      output_config: {
        effort: "low",
        format: { type: "json_schema", schema: responseSchema(devices.map((d) => d.id)) },
      },
      messages: [{
        role: "user",
        content:
          `Resident is at the ${room} panel. Time of day: ${tod}.\n\n` +
          `Devices (id | room | type | name | state):\n${home}\n\n` +
          `Resident said: "${text}"`,
      }],
    } as any);

    if (response.stop_reason === "refusal") return json({ reply: "Sorry, I can't help with that one.", actions: [], scene: null, sos: false });
    const out = response.content.find((b: any) => b.type === "text") as { text: string } | undefined;
    if (!out) return json({ error: "No answer." }, 502);
    const parsed = JSON.parse(out.text);
    return json({ ...parsed, model: MODEL });
  } catch (err) {
    if (err instanceof Anthropic.RateLimitError) return json({ error: "The assistant is busy — try again." }, 429);
    if (err instanceof Anthropic.APIError) {
      console.error("anthropic", err.status, err.message);
      return json({ error: "The assistant is unavailable." }, 502);
    }
    console.error(err);
    return json({ error: "Something went wrong." }, 500);
  }
});
