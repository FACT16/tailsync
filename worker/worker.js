/* Tailsync virtual-vet proxy.
   The Gemini key lives only here as a secret (GEMINI_KEY), never in the web page. */
const ALLOWED = [
  'https://fact16.github.io',
  'http://localhost:8765',
  'http://127.0.0.1:8765',
];
const PER_MIN = 8;            // requests per visitor per minute
const PER_DAY = 150;          // requests per visitor per day
const hits = new Map();       // best-effort, per Worker instance

function cors(origin) {
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Vary': 'Origin',
  };
}
const json = (obj, status, origin) =>
  new Response(JSON.stringify(obj), { status, headers: { 'Content-Type': 'application/json', ...cors(origin) } });

function limited(ip) {
  const now = Date.now();
  const h = (hits.get(ip) || []).filter(t => now - t < 86400000);
  const lastMin = h.filter(t => now - t < 60000).length;
  if (lastMin >= PER_MIN || h.length >= PER_DAY) { hits.set(ip, h); return true; }
  h.push(now); hits.set(ip, h);
  if (hits.size > 5000) hits.clear();
  return false;
}

export default {
  async fetch(req, env) {
    const origin = req.headers.get('Origin') || '';
    if (!ALLOWED.includes(origin)) return new Response('Forbidden', { status: 403 });
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors(origin) });
    if (req.method !== 'POST') return json({ error: 'Use POST' }, 405, origin);
    if (!env.GEMINI_KEY) return json({ error: 'The virtual vet isn\u2019t set up yet.' }, 500, origin);

    const ip = req.headers.get('CF-Connecting-IP') || 'unknown';
    if (limited(ip)) return json({ error: 'rate_limited' }, 429, origin);

    if (Number(req.headers.get('Content-Length') || 0) > 2_000_000) return json({ error: 'Photo too large' }, 413, origin);
    let body;
    try { body = await req.json(); } catch { return json({ error: 'Bad request' }, 400, origin); }
    const prompt = String(body?.prompt || '').slice(0, 12000);
    if (!prompt) return json({ error: 'Empty question' }, 400, origin);

    const parts = [{ text: prompt }];
    const m = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(body?.image || '');
    if (m) parts.unshift({ inline_data: { mime_type: m[1], data: m[2] } });

    /* Try fast models first; move on if one is missing, busy, out of free quota or slow. */
    const models = [env.MODEL, 'gemini-flash-lite-latest', 'gemini-flash-latest', 'gemini-2.5-flash-lite', 'gemini-2.5-flash']
      .filter((m, i, a) => m && a.indexOf(m) === i);
    const tried = [];
    let quota = false;
    for (const model of models) {
      const ctl = new AbortController();
      const timer = setTimeout(() => ctl.abort(), 30000);
      try {
        const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
          method: 'POST', signal: ctl.signal,
          headers: { 'Content-Type': 'application/json', 'x-goog-api-key': env.GEMINI_KEY },
          body: JSON.stringify({ contents: [{ role: 'user', parts }], generationConfig: { temperature: 0.4 } }),
        });
        if (!r.ok) { if (r.status === 429) quota = true; tried.push(model + ':' + r.status); continue; }
        const data = await r.json();
        const text = (data?.candidates?.[0]?.content?.parts || []).map(p => p.text || '').join('').trim();
        if (text) return json({ text, model }, 200, origin);
        tried.push(model + ':empty');
      } catch (e) {
        tried.push(model + ':' + (e.name === 'AbortError' ? 'timeout' : 'error'));
      } finally { clearTimeout(timer); }
    }
    return json({ error: quota ? 'quota' : 'upstream', tried }, quota ? 429 : 502, origin);
  },
};
