const $ = id => document.getElementById(id);
const say = (el, text, ok) => { el.textContent = text; el.style.color = ok ? 'var(--ok)' : 'var(--due)'; el.style.fontWeight = 600; };
// Loaded early, because some phones only allow copying straight after a tap.
let source = '';
fetch('backend.js').then(r => { if (!r.ok) throw 0; return r.text(); }).then(t => { source = t; }).catch(() => say($('said'), 'The code did not load. Reload this page.'));
$('copy').onclick = async () => {
  const code = $('code').value.trim();
  if (!code) { say($('said'), 'Choose an organiser code first.'); return $('code').focus(); }
  if (code.length < 6) { say($('said'), 'Use at least 6 characters.'); return $('code').focus(); }
  if (!source) return say($('said'), 'Still loading. Try again in a moment.');
  const text = source.replace("ORGANISER_CODE = ''", () => 'ORGANISER_CODE = ' + JSON.stringify(code));
  try { await navigator.clipboard.writeText(text); say($('said'), '✅ Copied. Go to step 2.', true); }
  catch { say($('said'), 'Your browser blocked copying. Open this page in Chrome or Safari.'); }
};
$('check').onclick = async () => {
  const url = $('url').value.trim();
  if (!/^https:\/\/script\.google\.com\/.+\/exec$/.test(url)) return say($('checked'), 'The address should start with https://script.google.com and end in /exec.');
  $('check').disabled = true; say($('checked'), 'Checking…', true);
  try {
    const r = await (await fetch(url, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: '{"action":"get","id":"check"}' })).json();
    if (!/not found/.test(r.error || '')) throw 0;
    say($('checked'), '✅ It works. Send this address to Claude.', true);
  } catch { say($('checked'), 'No answer from that address. Check that “Who has access” is set to Anyone.'); }
  $('check').disabled = false;
};
