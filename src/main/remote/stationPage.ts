/**
 * The guests' sharing station: a tablet on the venue Wi-Fi or a second screen on the booth computer.
 * A wall of the event's photos, newest first; tap one to scan its QR code or have it emailed.
 * One self-contained HTML file (works on a hotspot with no internet). Server text is only ever
 * inserted with textContent, never as HTML. An open photo closes by itself after a quiet minute,
 * so the next guest doesn't see someone else's email form.
 */
export function stationPage(): string {
  return `<!doctype html>
<html lang="en"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="theme-color" content="#0b0b0f"><title>Your photos · DSLR Snap</title>
<style>
  :root { --bg:#0b0b0f; --surface:#16161d; --surface2:#20202a; --line:#2c2c38; --text:#f4f2ee; --muted:#9a98a3; --accent:#ff7a59; --ink:#1a0d08; --ok:#3ccf8e; --bad:#ff5d6c; color-scheme: dark; }
  * { box-sizing: border-box; -webkit-tap-highlight-color: transparent; }
  html, body { margin: 0; height: 100%; }
  body { background: var(--bg); color: var(--text); font: 18px/1.4 system-ui, -apple-system, 'Segoe UI', sans-serif; -webkit-user-select: none; user-select: none; }
  header { position: sticky; top: 0; z-index: 2; display: flex; align-items: baseline; justify-content: space-between; gap: 16px; padding: 20px clamp(16px, 3vw, 40px) 14px; background: linear-gradient(var(--bg) 70%, transparent); }
  h1 { margin: 0; font-size: clamp(26px, 3.4vw, 44px); letter-spacing: -0.01em; }
  .hint { color: var(--muted); font-size: clamp(15px, 1.6vw, 20px); }
  main { padding: 0 clamp(16px, 3vw, 40px) 40px; }
  .wall { display: grid; grid-template-columns: repeat(auto-fill, minmax(clamp(150px, 18vw, 260px), 1fr)); gap: clamp(10px, 1.2vw, 18px); }
  .wall button { all: unset; cursor: pointer; display: block; border-radius: 14px; overflow: hidden; background: var(--surface); aspect-ratio: 2 / 3; position: relative; }
  .wall button:focus-visible { outline: 3px solid var(--accent); outline-offset: 3px; }
  .wall img { width: 100%; height: 100%; object-fit: cover; display: block; }
  .wall .new { position: absolute; top: 8px; left: 8px; background: var(--accent); color: var(--ink); font-size: 13px; font-weight: 700; padding: 3px 9px; border-radius: 999px; }
  .empty { color: var(--muted); text-align: center; margin-top: 18vh; font-size: clamp(18px, 2.2vw, 26px); }
  .sheet { position: fixed; inset: 0; z-index: 5; background: rgba(5,5,8,.97); display: none; align-items: center; justify-content: center; padding: clamp(12px, 3vw, 40px); }
  .sheet.on { display: flex; }
  .panel { display: grid; grid-template-columns: minmax(0, 1.1fr) minmax(280px, 0.9fr); gap: clamp(16px, 3vw, 40px); align-items: center; width: min(1200px, 100%); max-height: 100%; }
  .panel > img { width: 100%; max-height: calc(100vh - 80px); object-fit: contain; border-radius: 12px; background: var(--surface); }
  .side { display: flex; flex-direction: column; gap: 18px; }
  .side h2 { margin: 0; font-size: clamp(22px, 2.6vw, 34px); }
  .qr { background: #fff; border-radius: 16px; padding: 14px; width: min(320px, 100%); aspect-ratio: 1; }
  .qr img { width: 100%; height: 100%; display: block; image-rendering: pixelated; }
  .muted { color: var(--muted); font-size: 16px; }
  form { display: flex; flex-direction: column; gap: 10px; }
  input[type=email] { font: inherit; font-size: 20px; padding: 14px 16px; border-radius: 12px; border: 1px solid var(--line); background: var(--surface); color: var(--text); width: 100%; -webkit-user-select: text; user-select: text; }
  label.tick { display: flex; gap: 10px; align-items: flex-start; font-size: 15px; color: var(--muted); }
  label.tick input { width: 24px; height: 24px; flex-shrink: 0; margin: 0; }
  button.primary, button.ghost { font: inherit; font-weight: 600; border-radius: 999px; padding: 14px 22px; min-height: 52px; border: 1px solid transparent; cursor: pointer; }
  button.primary { background: var(--accent); color: var(--ink); }
  button.primary:disabled { opacity: .5; }
  button.ghost { background: var(--surface2); color: var(--text); border-color: var(--line); }
  .msg { min-height: 1.4em; font-size: 16px; }
  .msg.ok { color: var(--ok); } .msg.bad { color: var(--bad); }
  @media (max-width: 760px) { .panel { grid-template-columns: 1fr; overflow-y: auto; } .panel > img { max-height: 46vh; } .qr { width: 220px; } }
  @media (prefers-reduced-motion: no-preference) { .wall button { transition: transform .15s ease; } .wall button:active { transform: scale(.97); } }
</style></head>
<body>
<header><h1 id="title">Your photos</h1><span class="hint">Tap your photo to take it home</span></header>
<main><div class="wall" id="wall"></div><p class="empty" id="empty" hidden>Photos appear here as soon as they're taken.</p></main>
<div class="sheet" id="sheet" role="dialog" aria-modal="true" aria-labelledby="sheet-title">
  <div class="panel">
    <img id="big" alt="Your photo">
    <div class="side">
      <h2 id="sheet-title">Take it home</h2>
      <div id="qr-box" hidden>
        <div class="qr"><img id="qr" alt="QR code to download this photo"></div>
        <p class="muted">Scan with your phone's camera to save it.</p>
      </div>
      <p class="muted" id="qr-wait" hidden>The download link is on its way. Check back in a minute, or have it emailed.</p>
      <form id="mail" hidden>
        <input type="email" id="email" placeholder="you@example.com" autocomplete="off" inputmode="email" required maxlength="254" aria-label="Your email address">
        <label class="tick" id="consent-row" hidden><input type="checkbox" id="consent"><span id="consent-text"></span></label>
        <button class="primary" id="send">Email it to me</button>
        <p class="msg" id="msg" role="status"></p>
      </form>
      <button class="ghost" id="close" type="button">Back to all photos</button>
    </div>
  </div>
</div>
<script>
(function () {
  var base = location.pathname.replace(/\\/$/, '') + '/';
  var feed = null, shown = '', open = null, idle = 0, seen = {}, first = true;
  var $ = function (id) { return document.getElementById(id); };

  function render() {
    var wall = $('wall');
    var ids = feed.photos.map(function (p) { return p.id; }).join(',');
    if (feed.eventName) $('title').textContent = feed.eventName;
    $('empty').hidden = feed.photos.length > 0;
    if (ids === shown) return;
    shown = ids;
    wall.textContent = '';
    feed.photos.forEach(function (p) {
      var b = document.createElement('button');
      b.type = 'button';
      b.setAttribute('aria-label', 'Photo taken at ' + new Date(p.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
      var img = document.createElement('img');
      img.loading = 'lazy';
      img.alt = '';
      img.src = base + 'image/thumb/' + p.id;
      b.appendChild(img);
      if (!first && !seen[p.id]) { var n = document.createElement('span'); n.className = 'new'; n.textContent = 'New'; b.appendChild(n); }
      seen[p.id] = true;
      b.onclick = function () { show(p.id); };
      wall.appendChild(b);
    });
    first = false;
  }

  function current() { return feed && feed.photos.filter(function (p) { return p.id === open; })[0]; }

  function fill() {
    var p = current();
    if (!p) return close();
    $('qr-box').hidden = !p.qr;
    if (p.qr && !$('qr').src) $('qr').src = base + 'qr/' + p.id;
    var wait = $('qr-wait');
    wait.hidden = p.qr || (!feed.canQr && feed.canEmail);
    wait.textContent = feed.canQr ? 'The download link is on its way. Check back in a minute' + (feed.canEmail ? ', or have it emailed.' : '.') : 'Ask the booth team for a copy of this photo.';
    $('mail').hidden = !feed.canEmail;
    $('consent-row').hidden = !feed.consentText;
    $('consent-text').textContent = feed.consentText || '';
  }

  function show(id) {
    open = id; idle = 0;
    $('big').src = base + 'image/large/' + id;
    $('qr').removeAttribute('src');
    $('email').value = ''; $('consent').checked = false; $('msg').textContent = ''; $('msg').className = 'msg';
    fill();
    $('sheet').classList.add('on');
  }

  function close() {
    open = null;
    $('sheet').classList.remove('on');
    $('big').removeAttribute('src');
    $('email').value = '';
    $('email').blur();
  }

  $('close').onclick = close;
  $('sheet').addEventListener('click', function (e) { if (e.target === $('sheet')) close(); });
  ['pointerdown', 'keydown', 'input'].forEach(function (t) { document.addEventListener(t, function () { idle = 0; }, true); });
  setInterval(function () { if (open && ++idle >= 60) close(); }, 1000);

  $('mail').onsubmit = function (e) {
    e.preventDefault();
    var btn = $('send'), msg = $('msg');
    btn.disabled = true; msg.textContent = 'Sending…'; msg.className = 'msg';
    fetch(base + 'email', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ sessionId: open, email: $('email').value.trim(), marketing: $('consent').checked }) })
      .then(function (r) { return r.json().then(function (j) { return { ok: r.ok, j: j }; }); })
      .then(function (res) {
        if (res.ok) { msg.textContent = 'Done! Check your inbox in a few minutes.'; msg.className = 'msg ok'; $('email').value = ''; }
        else { msg.textContent = res.j.error || 'That didn\\u2019t work. Try again.'; msg.className = 'msg bad'; }
      })
      .catch(function () { msg.textContent = 'That didn\\u2019t work. Try again.'; msg.className = 'msg bad'; })
      .then(function () { btn.disabled = false; });
  };

  function poll() {
    fetch(base + 'photos', { cache: 'no-store' })
      .then(function (r) { if (!r.ok) throw new Error(); return r.json(); })
      .then(function (f) { feed = f; render(); if (open) fill(); })
      .catch(function () {})
      .then(function () { setTimeout(poll, 5000); });
  }
  poll();
})();
</script>
</body></html>`
}
