// Takes messages from the contact form (src/contact.js) and emails them to Higher Rank. Everything else
// on the site is a plain file and never reaches this code. Nothing is stored.
// Needs one thing switched on in Cloudflare first: Email Sending for the domain in FROM (see README).
const TO = 'N.Young@HigherRankMedia.com';
const FROM = { email: 'site@notify.higherrankmedia.com', name: 'Higher Rank website' };
const KINDS = { player: ['Tournament invite request', 'Player name or Discord'], sponsor: ['Tournament sponsorship', 'Company'] };

const reply = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
const line = (v, n) => String(v ?? '').replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, n);

export async function contact(request, env) {
  if (request.method !== 'POST') return reply(405, { ok: false, error: 'method' });
  const origin = request.headers.get('origin');
  if (origin && new URL(origin).host !== new URL(request.url).host) return reply(403, { ok: false, error: 'origin' });
  const raw = await request.text();
  if (raw.length > 8000) return reply(413, { ok: false, error: 'size' });
  let d;
  try { d = JSON.parse(raw); } catch (e) { return reply(400, { ok: false, error: 'json' }); }
  if (!d || typeof d !== 'object') return reply(400, { ok: false, error: 'json' });
  if (d.website) return reply(200, { ok: true }); // the hidden field: only a bot fills it in
  const kind = Object.hasOwn(KINDS, d.kind) ? d.kind : null;
  const name = line(d.name, 80), email = line(d.email, 120), extra = line(d.extra, 80), page = line(d.page, 80);
  const message = String(d.message ?? '').trim().slice(0, 2000);
  if (!kind || !name || !/^[^\s@,;<>"]+@[^\s@,;<>"]+\.[^\s@,;<>"]+$/.test(email)) return reply(400, { ok: false, error: 'fields' });
  if (env.LIMIT) {
    const { success } = await env.LIMIT.limit({ key: request.headers.get('cf-connecting-ip') || 'unknown' });
    if (!success) return reply(429, { ok: false, error: 'rate' });
  }
  const [subject, label] = KINDS[kind];
  const text = [`Name: ${name}`, `Email: ${email}`, extra && `${label}: ${extra}`, message && `\n${message}`, `\nSent from the form on ${page || 'the site'}. Reply to answer ${name}.`].filter(Boolean).join('\n');
  try {
    await env.EMAIL.send({ to: TO, from: FROM, replyTo: email, subject: `${subject}: ${name}`, text });
  } catch (e) {
    console.error('contact email', e?.code, e?.message);
    return reply(502, { ok: false, error: 'mail' });
  }
  return reply(200, { ok: true });
}

export default {
  fetch(request, env) {
    if (new URL(request.url).pathname === '/api/contact') return contact(request, env);
    return env.ASSETS.fetch(request);
  },
};
