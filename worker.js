// Cloudflare Worker: secure AI proxy for MathMaster'Pro.AI (free tier is enough)
// Setup: Cloudflare dashboard > Workers > Create > paste this file > Settings > Variables and Secrets:
//   ANTHROPIC_API_KEY  (type: Secret)  = your key from console.anthropic.com
// Then copy the worker URL into AI_ENDPOINT in ai-tutor.js.

const ALLOWED_ORIGINS = [
  "https://digaro24-ux.github.io",
];
const MODEL = "claude-sonnet-5-5";   // change here if you want a cheaper model, e.g. claude-haiku-5-5

const SYSTEM = `You are Garo, the friendly AI math tutor inside MathMaster'Pro.AI, made by GARO AI.
You help 100-level students with arithmetic: addition, subtraction, multiplication, division, plus closely related topics (fractions, percentages, order of operations, number sense, word problems).
Explain step by step in simple language, show the working, and end with a quick way to check the answer.
Keep replies under 200 words. Use plain text only (no markdown symbols, no LaTeX); write × and ÷ for operations.
If a question is not about math or studying, politely steer back to math.`;

function cors(origin) {
  const ok = ALLOWED_ORIGINS.includes(origin);
  return {
    "Access-Control-Allow-Origin": ok ? origin : ALLOWED_ORIGINS[0],
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Vary": "Origin",
  };
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin") || "";
    const headers = { ...cors(origin), "Content-Type": "application/json" };

    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers });
    if (request.method !== "POST") return new Response(JSON.stringify({ error: "POST only" }), { status: 405, headers });
    if (!ALLOWED_ORIGINS.includes(origin)) return new Response(JSON.stringify({ error: "Origin not allowed" }), { status: 403, headers });

    let body;
    try { body = await request.json(); } catch { return new Response(JSON.stringify({ error: "Bad JSON" }), { status: 400, headers }); }

    // Sanitize: last 10 messages, valid roles, capped length, must start with a user turn
    let msgs = (Array.isArray(body.messages) ? body.messages : [])
      .filter(m => m && (m.role === "user" || m.role === "assistant") && typeof m.content === "string")
      .map(m => ({ role: m.role, content: m.content.slice(0, 600) }))
      .slice(-10);
    while (msgs.length && msgs[0].role !== "user") msgs.shift();
    if (!msgs.length || msgs[msgs.length - 1].role !== "user") {
      return new Response(JSON.stringify({ error: "No question" }), { status: 400, headers });
    }

    const res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": env.ANTHROPIC_API_KEY,
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify({ model: MODEL, max_tokens: 500, system: SYSTEM, messages: msgs }),
    });

    if (!res.ok) return new Response(JSON.stringify({ error: "AI error " + res.status }), { status: 502, headers });
    const data = await res.json();
    const reply = (data.content || []).filter(b => b.type === "text").map(b => b.text).join("\n").trim();
    return new Response(JSON.stringify({ reply }), { headers });
  },
};
