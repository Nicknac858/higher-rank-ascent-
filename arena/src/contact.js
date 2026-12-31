// The way to reach Higher Rank, the same on every page: a short form over the arena. Any link with
// data-contact="player" or "sponsor" opens it. The link itself still points at an email address, so it
// works before this script runs and without it. Messages go to /api/contact (worker/index.js); if that
// cannot take one, the visitor keeps the text, ready to copy or open in their mail app.
import './contact.css';

export const EMAIL = 'N.Young@HigherRankMedia.com';
const KINDS = {
  player: { title: 'Request an invite', lead: 'Tell us who you are and we will get back to you.', extra: 'Player name or Discord', send: 'Send request', subject: 'Tournament invite request' },
  sponsor: { title: 'Become a sponsor', lead: 'Two slots are open. Leave your details and we will talk it through.', extra: 'Company', send: 'Send message', subject: 'Tournament sponsorship' },
};

let box = null;
const $ = (s) => box.querySelector(s);

function build() {
  box = document.createElement('dialog');
  box.className = 'contact';
  box.setAttribute('aria-labelledby', 'contact-title');
  box.dataset.lenisPrevent = '';
  box.innerHTML = `
    <form class="contact-form" novalidate>
      <button class="contact-close" type="button" aria-label="Close"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 3l10 10M13 3L3 13"/></svg></button>
      <h2 id="contact-title" tabindex="-1"></h2>
      <p class="contact-lead"></p>
      <fieldset class="contact-kind">
        <legend>I am</legend>
        <label><input type="radio" name="kind" value="player"><span>A player</span></label>
        <label><input type="radio" name="kind" value="sponsor"><span>A brand</span></label>
      </fieldset>
      <label class="contact-field"><span>Name</span><input name="name" autocomplete="name" required maxlength="80"><em class="contact-error" id="contact-e-name"></em></label>
      <label class="contact-field"><span>Email</span><input name="email" type="email" inputmode="email" autocomplete="email" required maxlength="120"><em class="contact-error" id="contact-e-email"></em></label>
      <label class="contact-field contact-wide"><span><b class="contact-extra"></b> <i>(optional)</i></span><input name="extra" maxlength="80"></label>
      <label class="contact-field contact-wide"><span>Message <i>(optional)</i></span><textarea name="message" rows="3" maxlength="2000"></textarea></label>
      <label class="contact-trap" aria-hidden="true">Leave this empty<input name="website" tabindex="-1" autocomplete="off"></label>
      <div class="contact-foot">
        <button class="contact-send" type="submit"></button>
        <p>Or email <a href="mailto:${EMAIL}">${EMAIL}</a></p>
      </div>
      <div class="contact-status" role="status" aria-live="polite"></div>
    </form>
    <div class="contact-done" hidden>
      <h2 tabindex="-1">Message sent</h2>
      <p></p>
      <button class="contact-send" type="button">Back to the arena</button>
    </div>`;
  document.body.append(box);
  // the page behind has its own keys, wheel and swipes: none of them while this is open
  for (const t of ['keydown', 'wheel', 'touchstart', 'touchmove', 'touchend']) box.addEventListener(t, (e) => e.stopPropagation(), { passive: true });
  const close = () => box.close();
  $('.contact-close').addEventListener('click', close);
  $('.contact-done button').addEventListener('click', close);
  box.addEventListener('pointerdown', (e) => { if (e.target === box) close(); }); // the dark ground round it
  $('.contact-kind').addEventListener('change', (e) => say(e.target.value));
  const form = $('form');
  form.addEventListener('submit', submit);
  form.addEventListener('input', (e) => { if (e.target.getAttribute('aria-invalid')) mark(e.target, ''); });
}

function say(kind) {
  const k = KINDS[kind];
  $('#contact-title').textContent = k.title;
  $('.contact-lead').textContent = k.lead;
  $('.contact-extra').textContent = k.extra;
  $('form .contact-send').textContent = k.send;
  $(`[name=kind][value=${kind}]`).checked = true;
}

export function openContact(kind = 'player') {
  if (!box) build();
  $('form').hidden = false;
  $('.contact-done').hidden = true;
  $('.contact-status').replaceChildren();
  say(kind in KINDS ? kind : 'player');
  if (!box.open) box.showModal();
  $('#contact-title').focus({ preventScroll: true });
}

function mark(input, text) {
  const e = $(`#contact-e-${input.name}`);
  if (!e) return;
  e.textContent = text;
  if (text) { input.setAttribute('aria-invalid', 'true'); input.setAttribute('aria-describedby', e.id); } else { input.removeAttribute('aria-invalid'); input.removeAttribute('aria-describedby'); }
}

async function submit(e) {
  e.preventDefault();
  const form = e.target, f = form.elements, send = form.querySelector('.contact-send');
  if (send.disabled) return;
  mark(f.name, f.name.value.trim() ? '' : 'Add your name.');
  mark(f.email, !f.email.value.trim() ? 'Add your email so we can reply.' : f.email.validity.valid ? '' : 'That email looks incomplete.');
  const bad = form.querySelector('[aria-invalid]');
  if (bad) return bad.focus();
  const data = Object.fromEntries(new FormData(form));
  const k = KINDS[data.kind];
  send.disabled = true;
  send.textContent = 'Sending…';
  let sent = false;
  try {
    const r = await fetch('/api/contact', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...data, page: location.pathname }), signal: AbortSignal.timeout(12000) });
    sent = r.ok && (await r.json()).ok === true;
  } catch (err) { /* offline, or no mail service behind this copy of the site */ }
  send.disabled = false;
  send.textContent = sent ? k.send : 'Try again';
  if (sent) {
    form.hidden = true;
    $('.contact-done').hidden = false;
    $('.contact-done p').textContent = `Thanks, ${data.name.trim()}. We will reply to ${data.email.trim()}.`;
    $('.contact-done h2').focus({ preventScroll: true });
    form.reset();
    return;
  }
  const text = [`Name: ${data.name}`, `Email: ${data.email}`, data.extra && `${k.extra}: ${data.extra}`, data.message && `\n${data.message}`].filter(Boolean).join('\n');
  const st = $('.contact-status');
  const p = document.createElement('p');
  p.textContent = `That did not send. Nothing you typed is lost: copy it and email it to ${EMAIL}, or open it in your mail app.`;
  const copy = document.createElement('button');
  copy.type = 'button';
  copy.textContent = 'Copy message';
  copy.addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(`To: ${EMAIL}\n${k.subject}\n\n${text}`); copy.textContent = 'Copied'; } catch (err) { copy.textContent = 'Copy is blocked here'; }
  });
  const mail = document.createElement('a');
  mail.textContent = 'Open in mail app';
  mail.href = `mailto:${EMAIL}?subject=${encodeURIComponent(k.subject)}&body=${encodeURIComponent(text)}`;
  st.replaceChildren(p, copy, mail);
  st.scrollIntoView({ block: 'nearest' });
}

export function initContact() {
  if (typeof HTMLDialogElement === 'undefined') return; // very old browsers keep the email links
  // capture: the home page scrolls to #links of its own accord
  document.addEventListener('click', (e) => {
    const a = e.target instanceof Element && e.target.closest('[data-contact]');
    if (!a || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    e.stopPropagation();
    openContact(a.dataset.contact);
  }, true);
}
