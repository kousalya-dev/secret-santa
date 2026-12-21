'use strict';
const $app = document.getElementById('app');
const LS = { get: (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} }, del: (k) => { try { localStorage.removeItem(k); } catch {} } };

async function api(action, data = {}) {
  let r, j;
  try {
    r = await fetch('/api/rpc', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action, ...data }) });
    j = await r.json();
  } catch { throw new Error('Network problem. Try again.'); }
  if (!r.ok) throw new Error(j.error || 'Something went wrong');
  return j;
}

function h(tag, attrs, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (k === 'class') e.className = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (v === true) e.setAttribute(k, '');
    else if (v !== false && v != null) e.setAttribute(k, v);
  }
  for (const k of kids.flat()) if (k != null && k !== false) e.append(k.nodeType ? k : document.createTextNode(k));
  return e;
}
function toast(msg) { const t = document.getElementById('toast'); t.textContent = msg; t.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('on'), 2200); }
function mount(...nodes) { $app.replaceChildren(...nodes); window.scrollTo({ top: 0 }); }
const hero = (sub) => h('div', { class: 'hero' }, h('span', { class: 'emoji' }, '🎅'), h('h1', {}, 'Secret Santa'), sub && h('p', {}, sub));
const field = (label, input, hint) => [h('label', {}, label), input, hint && h('div', { class: 'hint' }, hint)];
const errBox = () => h('div', { class: 'err', hidden: true });
function showErr(box, msg) { box.textContent = msg; box.hidden = !msg; }
async function busy(btn, box, fn) {
  const t = btn.textContent; btn.disabled = true; btn.replaceChildren(h('span', { class: 'spin' })); if (box) showErr(box, '');
  try { return await fn(); } catch (e) { if (box) showErr(box, e.message); else toast(e.message); } finally { btn.disabled = false; btn.textContent = t; }
}
async function copy(text) {
  try { await navigator.clipboard.writeText(text); toast('Copied! 🎄'); } catch { prompt('Copy this:', text); }
}

function shrink(file, max = 480) {
  return new Promise((resolve, reject) => {
    const img = new Image(), u = URL.createObjectURL(file);
    img.onload = () => {
      const s = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement('canvas'); c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(u);
      resolve(c.toDataURL('image/jpeg', 0.82));
    };
    img.onerror = () => reject(new Error('Could not read that image. Try a JPG or PNG.'));
    img.src = u;
  });
}

/* Crop a chosen photo to a square (drag to move, slider to zoom). Resolves with a JPEG data URL, or null if cancelled. */
function cropPhoto(file, out = 480) {
  return new Promise((resolve, reject) => {
    const img = new Image(), u = URL.createObjectURL(file);
    img.onerror = () => { URL.revokeObjectURL(u); reject(new Error('Could not read that image. Try a JPG or PNG.')); };
    img.onload = () => {
      const V = 280, base = Math.max(V / img.width, V / img.height);
      let zoom = 1, ox = (V - img.width * base) / 2, oy = (V - img.height * base) / 2;
      const size = () => [img.width * base * zoom, img.height * base * zoom];
      const clamp = () => { const [w, hh] = size(); ox = Math.min(0, Math.max(V - w, ox)); oy = Math.min(0, Math.max(V - hh, oy)); };
      const cv = h('canvas', { width: V, height: V, class: 'cropcv' });
      const g = cv.getContext('2d');
      const draw = () => {
        const [w, hh] = size();
        g.clearRect(0, 0, V, V); g.drawImage(img, ox, oy, w, hh);
        g.save(); g.fillStyle = 'rgba(0,0,0,.55)'; g.beginPath(); g.rect(0, 0, V, V); g.arc(V / 2, V / 2, V / 2 - 6, 0, Math.PI * 2); g.fill('evenodd'); g.restore();
        g.strokeStyle = '#f6c453'; g.lineWidth = 3; g.beginPath(); g.arc(V / 2, V / 2, V / 2 - 6, 0, Math.PI * 2); g.stroke();
      };
      let drag = null;
      cv.addEventListener('pointerdown', (e) => { cv.setPointerCapture(e.pointerId); drag = [e.clientX, e.clientY]; });
      cv.addEventListener('pointermove', (e) => {
        if (!drag) return;
        const k = V / cv.getBoundingClientRect().width;
        ox += (e.clientX - drag[0]) * k; oy += (e.clientY - drag[1]) * k; drag = [e.clientX, e.clientY]; clamp(); draw();
      });
      const end = () => { drag = null; };
      cv.addEventListener('pointerup', end); cv.addEventListener('pointercancel', end);
      const zr = h('input', { type: 'range', min: 1, max: 3, step: 0.01, value: 1, 'aria-label': 'Zoom' });
      zr.oninput = () => {
        const [w, hh] = size(), cx = (V / 2 - ox) / w, cy = (V / 2 - oy) / hh;
        zoom = +zr.value; const [w2, h2] = size(); ox = V / 2 - cx * w2; oy = V / 2 - cy * h2; clamp(); draw();
      };
      const close = (v) => { URL.revokeObjectURL(u); ov.remove(); resolve(v); };
      const use = h('button', { class: 'green', onclick: () => {
        const c = document.createElement('canvas'); c.width = c.height = out;
        const k = out / V, [w, hh] = size();
        c.getContext('2d').drawImage(img, ox * k, oy * k, w * k, hh * k);
        close(c.toDataURL('image/jpeg', 0.85));
      } }, 'Use photo');
      const cancel = h('button', { class: 'ghost', onclick: () => close(null) }, 'Cancel');
      const ov = h('div', { class: 'ov crop' }, h('div', { class: 'tagcard' },
        h('h3', {}, 'Crop photo'), cv, h('p', { class: 'hint' }, 'Drag to move, slide to zoom'), zr, h('div', { class: 'row' }, cancel, use)));
      document.body.append(ov); draw();
    };
    img.src = u;
  });
}

/* ---------- home location picker (Leaflet + OpenStreetMap, loaded only when needed) ---------- */
const LF = 'https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/';
let leafletP = null;
function loadLeaflet() {
  if (window.L) return Promise.resolve();
  if (leafletP) return leafletP;
  leafletP = new Promise((resolve, reject) => {
    document.head.append(h('link', { rel: 'stylesheet', href: LF + 'leaflet.css', integrity: 'sha384-sHL9NAb7lN7rfvG5lfHpm643Xkcjzp4jFvuavGOndn6pjVqS6ny56CAt3nsEVT4H', crossorigin: '' }));
    document.head.append(h('script', { src: LF + 'leaflet.js', integrity: 'sha384-cxOPjt7s7Iz04uaHJceBmS+qpjv2JkIHNVcuOrM+YHwZOmJGBXI00mdUXEq65HTH', crossorigin: '', onload: resolve, onerror: () => { leafletP = null; reject(new Error('Could not load the map. Check your internet and try again.')); } }));
  });
  return leafletP;
}
function mapPicker(initial, onAddress) {
  let pos = initial ? { lat: initial.lat, lng: initial.lng } : null, map = null, marker = null, geoT = null;
  const status = h('div', { class: 'hint' }, 'Not picked yet. Use your current location or drop the pin on your home.');
  const mapEl = h('div', { class: 'map' }, h('div', { class: 'big' }, h('span', { class: 'spin' })));
  const search = h('input', { placeholder: 'Search your area, street or landmark', maxlength: 100 });
  const sBtn = h('button', { type: 'button', class: 'ghost' }, 'Search');
  const gps = h('button', { type: 'button', class: 'green' }, '📍 Use my current location');
  const note = (t) => { status.textContent = t; };
  async function lookup(url) { const r = await fetch(url, { headers: { Accept: 'application/json' } }); if (!r.ok) throw new Error('lookup failed'); return r.json(); }
  function set(lat, lng, fly) {
    pos = { lat: +lat.toFixed(6), lng: +lng.toFixed(6) };
    if (marker) marker.setLatLng([lat, lng]);
    else {
      marker = L.marker([lat, lng], { draggable: true }).addTo(map);
      marker.on('dragend', () => { const q = marker.getLatLng(); set(q.lat, q.lng); });
    }
    if (fly) map.setView([lat, lng], Math.max(map.getZoom(), 17));
    note('✅ Pinned (' + pos.lat.toFixed(5) + ', ' + pos.lng.toFixed(5) + '). Drag the pin or tap the map to fine-tune.');
    clearTimeout(geoT);
    geoT = setTimeout(async () => { try { const d = await lookup('https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=18&lat=' + pos.lat + '&lon=' + pos.lng); if (d && d.display_name && onAddress) onAddress(d.display_name); } catch {} }, 700);
  }
  gps.onclick = () => {
    if (!navigator.geolocation) return note('This device cannot share its location. Search or tap the map instead.');
    note('Finding you…');
    navigator.geolocation.getCurrentPosition((p) => set(p.coords.latitude, p.coords.longitude, true), () => note('Could not get your location. Allow location access, or search / tap the map instead.'), { enableHighAccuracy: true, timeout: 15000 });
  };
  const doSearch = async () => {
    const q = search.value.trim(); if (!q) return;
    note('Searching…');
    try { const d = await lookup('https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&q=' + encodeURIComponent(q)); if (!d.length) return note('No match. Try a nearby landmark or tap the map.'); set(+d[0].lat, +d[0].lon, true); } catch { note('Search is unavailable. Tap the map instead.'); }
  };
  sBtn.onclick = doSearch;
  search.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); doSearch(); } });
  loadLeaflet().then(() => {
    mapEl.replaceChildren();
    map = L.map(mapEl, { zoomControl: true }).setView(pos ? [pos.lat, pos.lng] : [10.5, 76.3], pos ? 17 : 7);
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '&copy; OpenStreetMap contributors' }).addTo(map);
    map.on('click', (e) => set(e.latlng.lat, e.latlng.lng));
    if (pos) set(pos.lat, pos.lng);
    [100, 400, 1000].forEach((t) => setTimeout(() => map && map.invalidateSize(), t));
  }).catch((e) => { mapEl.replaceChildren(h('div', { class: 'err' }, e.message)); });
  const el = h('div', {}, gps, h('div', { class: 'row mapsearch', style: 'margin-top:8px' }, search, sBtn), mapEl, status);
  return { el, pos: () => pos };
}

/* ---------- finale: group artwork, shown once every card is picked ---------- */
let artP = null, finaleBang = false;
function loadArt() {
  if (window.SS_ART) return Promise.resolve(window.SS_ART);
  if (!artP) artP = new Promise((res, rej) => document.head.append(h('script', { src: 'art.js', onload: () => res(window.SS_ART), onerror: () => { artP = null; rej(new Error('art')); } })));
  return artP;
}
const allPicked = (room) => room.phase === 'drawn' && room.cards > 0 && room.taken.length === room.cards;
function finale(room) {
  if (!allPicked(room)) return null;
  const img = h('img', { class: 'finart', alt: 'Our Secret Santa group, painted', hidden: true });
  const dl = h('a', { class: 'btn', download: 'our-secret-santa.webp', hidden: true }, '⬇️ Save our picture');
  loadArt().then((src) => { img.src = src; img.hidden = false; dl.href = src; dl.hidden = false; }).catch(() => {});
  if (!finaleBang) { finaleBang = true; setTimeout(confetti, 300); }
  return h('div', { class: 'panel big finale' }, h('span', { class: 'e' }, '🎄'), h('h2', {}, 'Everyone has picked!'),
    h('p', {}, 'Merry Christmas! Here is our gang, painted.'), img, dl);
}

/* ---------- snow + confetti ---------- */
(function snow() {
  const c = document.getElementById('snow'), x = c.getContext('2d'); let w, hh, flakes = [];
  const size = () => { w = c.width = innerWidth; hh = c.height = innerHeight; flakes = Array.from({ length: Math.min(90, Math.floor(w / 12)) }, () => ({ x: Math.random() * w, y: Math.random() * hh, r: Math.random() * 2.6 + .8, s: Math.random() * .8 + .3, d: Math.random() * Math.PI * 2 })); };
  size(); addEventListener('resize', size);
  if (matchMedia('(prefers-reduced-motion:reduce)').matches) return;
  (function tick() {
    x.clearRect(0, 0, w, hh); x.fillStyle = 'rgba(255,255,255,.85)';
    for (const f of flakes) { f.y += f.s; f.d += .01; f.x += Math.sin(f.d) * .4; if (f.y > hh) { f.y = -5; f.x = Math.random() * w; } x.beginPath(); x.arc(f.x, f.y, f.r, 0, 7); x.fill(); }
    requestAnimationFrame(tick);
  })();
})();
function confetti() {
  if (matchMedia('(prefers-reduced-motion:reduce)').matches) return;
  const c = document.getElementById('confetti'), x = c.getContext('2d'); c.width = innerWidth; c.height = innerHeight;
  const cols = ['#c8102e', '#f6c453', '#25a56b', '#fff6e5', '#ff6b81'];
  const ps = Array.from({ length: 140 }, () => ({ x: innerWidth / 2, y: innerHeight / 2.4, vx: (Math.random() - .5) * 16, vy: Math.random() * -15 - 3, g: .35, s: Math.random() * 8 + 4, c: cols[Math.random() * cols.length | 0], a: Math.random() * 6, va: (Math.random() - .5) * .4, life: 1 }));
  (function tick() {
    x.clearRect(0, 0, c.width, c.height); let alive = false;
    for (const p of ps) { p.vy += p.g; p.x += p.vx; p.y += p.vy; p.a += p.va; p.life -= .006; if (p.life > 0 && p.y < c.height + 20) { alive = true; x.save(); x.globalAlpha = Math.max(p.life, 0); x.translate(p.x, p.y); x.rotate(p.a); x.fillStyle = p.c; x.fillRect(-p.s / 2, -p.s / 3, p.s, p.s / 1.6); x.restore(); } }
    if (alive) requestAnimationFrame(tick); else x.clearRect(0, 0, c.width, c.height);
  })();
}

/* ---------- routing ---------- */
let timer = null;
function route() {
  clearInterval(timer); timer = null;
  const m = location.hash.match(/^#\/([rh])\/([A-Za-z0-9]+)/);
  window.ssView && window.ssView(m ? (m[1] === 'h' ? 'host' : 'player') : 'home');
  if (m) roomPage(m[2].toUpperCase(), m[1] === 'h'); else home();
}
addEventListener('hashchange', route);

/* ---------- home ---------- */
function home() {
  const name = h('input', { placeholder: 'e.g. Office Secret Santa 2026', maxlength: 40 });
  const pass = h('input', { type: 'password', placeholder: 'min 4 characters', autocomplete: 'new-password' });
  const e1 = errBox();
  const create = h('button', { class: 'full' }, '🎄 Create Secret Santa');
  create.onclick = () => busy(create, e1, async () => {
    const { code } = await api('createRoom', { name: name.value, hostPass: pass.value });
    window.ssTrack && window.ssTrack('group_created');
    LS.set('ssh:' + code, pass.value); LS.set('tab:' + code, 'host');
    location.hash = '#/h/' + code;
  });
  const code = h('input', { placeholder: 'ABCDE', maxlength: 10, style: 'text-transform:uppercase;letter-spacing:4px;text-align:center' });
  const go = h('button', { class: 'green full' }, '🎁 Join with code');
  go.onclick = () => { if (code.value.trim()) location.hash = '#/r/' + code.value.trim().toUpperCase(); };
  mount(hero('Shuffle names. Pick a card. Keep it secret.'),
    h('div', { class: 'panel' }, h('h2', {}, "I'm the host"), ...field('Group name', name), ...field('Host passcode', pass, "You'll need this to add names and shuffle. Keep it safe."), e1, create),
    h('div', { class: 'panel' }, h('h2', {}, 'Got a code?'), ...field('Room code', code), go),
    h('p', { class: 'sub' }, '🔒 Names are shuffled on the server. Not even the host can see who has whom.'));
}

/* ---------- room ---------- */
async function roomPage(code, isHost) {
  mount(hero(), h('div', { class: 'big' }, h('span', { class: 'spin' })));
  let room;
  try { room = await api('getRoom', { code }); } catch (e) {
    mount(hero(), h('div', { class: 'panel' }, h('div', { class: 'err' }, e.message), h('button', { class: 'full', onclick: () => { location.hash = ''; } }, '← Back')));
    return;
  }
  const hostPass = LS.get('ssh:' + code);
  let tab = isHost ? (LS.get('tab:' + code) || 'host') : 'play';
  const content = h('div');
  const head = h('div');
  const draw = () => {
    head.replaceChildren(...[h('div', { class: 'hero' }, h('span', { class: 'emoji' }, '🎅'), h('h1', {}, room.name), h('p', {}, 'Room ' + room.code)),
      isHost && h('div', { class: 'tabs' },
        h('button', { class: tab === 'play' ? 'on' : '', onclick: () => { tab = 'play'; LS.set('tab:' + code, tab); draw(); } }, '🎁 Play'),
        h('button', { class: tab === 'host' ? 'on' : '', onclick: () => { tab = 'host'; LS.set('tab:' + code, tab); draw(); } }, '👑 Host'))].filter(Boolean));
    clearInterval(timer);
    (tab === 'host' ? hostTab : playTab)(code, room, content, (r) => { room = r; });
  };
  mount(head, content);
  draw();
}

/* ---------- host ---------- */
async function hostTab(code, room, box, setRoom) {
  let pass = LS.get('ssh:' + code);
  if (!pass) {
    const p = h('input', { type: 'password', placeholder: 'Host passcode' }); const e = errBox(); const b = h('button', { class: 'full' }, 'Unlock host panel');
    b.onclick = () => busy(b, e, async () => { const r = await api('getRoom', { code, hostPass: p.value }); LS.set('ssh:' + code, p.value); setRoom(r); route(); });
    box.replaceChildren(h('div', { class: 'panel' }, h('h2', {}, 'Host login'), ...field('Passcode', p), e, b));
    return;
  }
  let r;
  try { r = await api('getRoom', { code, hostPass: pass }); } catch (e) {
    LS.del('ssh:' + code);
    box.replaceChildren(h('div', { class: 'panel' }, h('div', { class: 'err' }, e.message), h('button', { class: 'full', onclick: route }, 'Try again')));
    return;
  }
  setRoom(r);
  const canon = (document.querySelector('link[rel=canonical]') || {}).href;
  const link = (/^(localhost|127\.0\.0\.1)$/.test(location.hostname) || !canon ? location.origin + '/' : canon) + '#/r/' + code;
  const list = h('div', { class: 'chips' });
  const status = h('div');
  const shuffleBtn = h('button', { class: 'gold full' }, '🔀 Shuffle names & start');
  const eShuffle = errBox();

  const names = h('textarea', { placeholder: 'One name per line\nPriya\nArjun\nMeera' });
  const eAdd = errBox();
  const add = h('button', { class: 'green full' }, '➕ Add names');
  add.onclick = () => busy(add, eAdd, async () => {
    const list = names.value.split(/[\n,]/);
    r = await api('addPeople', { code, hostPass: pass, names: list }); names.value = ''; paint();
  });

  const thumbs = {};
  const photoBtn = (p) => {
    const f = h('input', { type: 'file', accept: 'image/*', hidden: true });
    const b = h('button', { class: 'ghost', title: 'Upload photo' }, p.hasPhoto ? '📷 ✓' : '📷 Upload');
    b.onclick = () => f.click();
    f.onchange = async () => {
      if (!f.files[0]) return;
      b.disabled = true; b.textContent = '…';
      try { const data = await cropPhoto(f.files[0]); if (data) { r = await api('setPhoto', { code, hostPass: pass, id: p.id, data }); thumbs[p.id] = data; toast('Photo saved 📷'); } } catch (e) { toast(e.message); }
      f.value = '';
      paint();
    };
    return h('span', {}, b, f);
  };

  function paint() {
    const drawn = r.phase === 'drawn';
    list.replaceChildren(...r.people.map((p) => h('div', { class: 'chip' },
      thumbs[p.id] && h('img', { class: 'thumb', src: thumbs[p.id], alt: '' }),
      h('span', { class: 'n' }, p.name),
      photoBtn(p),
      drawn ? h('span', { class: 'tag ' + (p.picked ? 'pick' : '') }, p.picked ? '🎁 picked' : 'waiting')
            : h('span', { class: 'tag ' + (p.joined ? 'yes' : '') }, p.joined ? '✓ joined' : 'not joined'),
      !drawn && h('button', { class: 'x', title: 'Remove', onclick: async () => { try { r = await api('removePerson', { code, hostPass: pass, id: p.id }); paint(); } catch (e) { toast(e.message); } } }, '×'))));
    const joined = r.people.filter((p) => p.joined).length;
    if (!r.people.length) list.replaceChildren(h('div', { class: 'hint' }, 'No names yet. Add everyone playing, including yourself.'));
    status.replaceChildren(drawn
      ? h('div', { class: 'ok' }, `🎉 Shuffled! ${r.taken.length} of ${r.cards} cards picked. Share the link so everyone can reveal theirs.`)
      : h('div', { class: 'hint' }, `${joined} of ${r.people.length} have added their address. Shuffle unlocks when everyone has joined (min 3).`));
    shuffleBtn.hidden = drawn;
    shuffleBtn.disabled = r.people.length < 3 || joined < r.people.length;
    addPanel.hidden = drawn;
    if (allPicked(r) !== finOn) { finOn = allPicked(r); fin.replaceChildren(...[finale(r)].filter(Boolean)); }
  }
  shuffleBtn.onclick = () => {
    if (!confirm('Shuffle now? No one can be added or removed after this.')) return;
    busy(shuffleBtn, eShuffle, async () => { r = await api('draw', { code, hostPass: pass }); window.ssTrack && window.ssTrack('shuffle_completed', { participants: r.people.length }); paint(); confetti(); toast('Shuffled! Nobody can see who has whom 🤫'); });
  };

  const linkIn = h('input', { value: link, readonly: true, onclick: (e) => e.target.select() });
  const shareBtn = h('button', { class: 'gold' }, 'Share');
  shareBtn.onclick = () => (navigator.share ? navigator.share({ title: room.name, text: `Join our Secret Santa 🎅 Room code: ${code}`, url: link }).catch(() => {}) : copy(link));
  const addPanel = h('div', { class: 'panel' }, h('h2', {}, '1 · Add people'), names, eAdd, add);

  const fin = h('div');
  let finOn = false;
  box.replaceChildren(
    fin,
    h('div', { class: 'panel' }, h('h2', {}, 'Share with friends'), h('div', { class: 'code' }, code),
      h('div', { class: 'share' }, linkIn, h('button', { class: 'ghost', onclick: () => copy(link) }, 'Copy'), shareBtn),
      h('div', { class: 'hint' }, 'Everyone opens the link, picks their own name, and adds address, location link and phone.')),
    addPanel,
    h('div', { class: 'panel' }, h('h2', {}, '2 · Shuffle'), list, status, eShuffle, shuffleBtn),
    h('p', { class: 'sub' }, '🤫 You will not see who has whom. Only each person sees their own giftee.'));
  paint();
  timer = setInterval(async () => { try { r = await api('getRoom', { code, hostPass: pass }); paint(); } catch {} }, 6000);
}

/* ---------- play ---------- */
function playTab(code, room, box, setRoom) {
  const sess = LS.get('ss:' + code);
  if (sess) return enter(code, sess, box, setRoom);
  joinForms(code, room, box, setRoom);
}

function joinForms(code, room, box, setRoom, prefill) {
  const joinable = room.people.filter((p) => !p.joined);
  const joined = room.people.filter((p) => p.joined);
  let mode = prefill || (joinable.length && room.phase === 'joining') ? 'join' : 'login';
  const wrap = h('div');
  const render = () => {
    const toggles = h('div', { class: 'tabs' },
      h('button', { class: mode === 'join' ? 'on' : '', onclick: () => { mode = 'join'; render(); } }, 'New here'),
      h('button', { class: mode === 'login' ? 'on' : '', onclick: () => { mode = 'login'; render(); } }, 'Already joined'));
    wrap.replaceChildren(...(prefill ? [] : [toggles]), mode === 'join' ? joinForm() : loginForm());
  };
  function joinForm() {
    if (room.phase !== 'joining') return h('div', { class: 'panel' }, h('div', { class: 'err' }, 'Shuffle is already done. If you joined earlier, use “Already joined”.'));
    if (!room.people.length) return h('div', { class: 'panel' }, h('h2', {}, 'Hang on…'), h('p', {}, 'The host has not added names yet. Check back soon.'));
    const who = h('select', {}, h('option', { value: '' }, '— pick your name —'), ...(prefill ? room.people : joinable).map((p) => h('option', { value: p.id }, p.name)));
    if (prefill) who.value = prefill.id, who.disabled = true;
    const pin = h('input', { type: 'password', placeholder: '4–12 letters or digits', autocomplete: 'off', maxlength: 12 });
    const phone = h('input', { type: 'tel', placeholder: '+91 98765 43210', value: prefill?.phone || '', maxlength: 20 });
    const addr = h('textarea', { placeholder: 'House / flat no, street, area, city, PIN code', maxlength: 300 }); addr.value = prefill?.address || '';
    const pick = mapPicker(prefill && prefill.lat != null ? { lat: prefill.lat, lng: prefill.lng } : null, (text) => { if (!addr.value.trim()) addr.value = text; });
    const apps = h('input', { placeholder: 'e.g. Swiggy, Zomato, Amazon', value: (prefill?.apps || []).join(', '), maxlength: 300 });
    const appRow = h('div', { class: 'row', style: 'margin-top:8px' }, ...['Swiggy', 'Zomato', 'Blinkit', 'Amazon', 'Flipkart'].map((n) => h('button', { type: 'button', class: 'ghost', onclick: () => { const cur = apps.value.split(',').map((s) => s.trim()).filter(Boolean); if (!cur.some((c) => c.toLowerCase() === n.toLowerCase())) { cur.push(n); apps.value = cur.join(', '); } } }, n)));
    const e = errBox(); const b = h('button', { class: 'full' }, prefill ? '💾 Save changes' : '🎅 Join Secret Santa');
    b.onclick = () => busy(b, e, async () => {
      if (!who.value) throw new Error('Pick your name');
      if (!pin.value || !phone.value.trim() || !addr.value.trim() || !apps.value.trim()) throw new Error('All fields are required');
      const loc = pick.pos(); if (!loc) throw new Error('Pick your home location on the map');
      const r = await api('join', { code, id: who.value, pin: pin.value, phone: phone.value, address: addr.value, lat: loc.lat, lng: loc.lng, apps: apps.value });
      LS.set('ss:' + code, { id: who.value, pin: pin.value }); toast('You are in! 🎄'); enter(code, LS.get('ss:' + code), box, setRoom);
    });
    return h('div', { class: 'panel' }, h('h2', {}, prefill ? 'Edit my details' : 'Join the fun'),
      ...field('Your name *', who),
      ...field(prefill ? 'Your PIN *' : 'Create a PIN *', pin, prefill ? null : 'You will need this PIN to open your card later. Remember it.'),
      ...field('Phone number *', phone, 'Your Secret Santa will see this so the gift can reach you.'),
      ...field('Full address *', addr),
      ...field('Home location on the map *', pick.el, 'Tap “Use my current location” while you are at home, or search and drop the pin exactly on your house. Your Santa gets a Google Maps link to this pin.'),
      ...field('Delivery apps at your location *', apps, 'Add every app that delivers to you (as many as you like), separated by commas, so your Santa knows what to order from.'), appRow,
      e, b);
  }
  function loginForm() {
    if (!joined.length) return h('div', { class: 'panel' }, h('div', { class: 'hint' }, 'Nobody has joined yet.'));
    const who = h('select', {}, h('option', { value: '' }, '— pick your name —'), ...joined.map((p) => h('option', { value: p.id }, p.name)));
    const pin = h('input', { type: 'password', placeholder: 'Your PIN', maxlength: 12 });
    const e = errBox(); const b = h('button', { class: 'green full' }, '🔓 Log in');
    b.onclick = () => busy(b, e, async () => {
      if (!who.value) throw new Error('Pick your name');
      await api('login', { code, id: who.value, pin: pin.value });
      LS.set('ss:' + code, { id: who.value, pin: pin.value }); enter(code, LS.get('ss:' + code), box, setRoom);
    });
    return h('div', { class: 'panel' }, h('h2', {}, 'Welcome back'), ...field('Your name', who), ...field('PIN', pin), e, b);
  }
  render();
  box.replaceChildren(wrap);
}

async function enter(code, sess, box, setRoom) {
  box.replaceChildren(h('div', { class: 'big' }, h('span', { class: 'spin' })));
  let data;
  try { data = await api('login', { code, id: sess.id, pin: sess.pin }); } catch (e) {
    LS.del('ss:' + code);
    const room = await api('getRoom', { code }).catch(() => null);
    if (room) { joinForms(code, room, box, setRoom); box.prepend(h('div', { class: 'err' }, e.message)); }
    return;
  }
  let { me, room } = data; setRoom(room);
  const logout = h('p', { class: 'sub' }, `Not ${me.name}? `, h('a', { href: '#', onclick: (ev) => { ev.preventDefault(); LS.del('ss:' + code); route(); } }, 'Switch person'));

  const paint = () => {
    if (room.phase === 'joining') {
      box.replaceChildren(
        h('div', { class: 'panel big' }, h('span', { class: 'e' }, '⏳'), h('h2', {}, `You're in, ${me.name}!`),
          h('p', {}, 'Waiting for the host to shuffle the names. This page updates automatically.'),
          h('p', { class: 'hint' }, `${room.people.filter((p) => p.joined).length} of ${room.people.length} joined`)),
        h('div', { class: 'panel' }, h('h3', {}, 'My details'),
          h('div', { class: 'info' }, h('b', {}, 'Phone'), me.phone), h('div', { class: 'info' }, h('b', {}, 'Address'), me.address), h('div', { class: 'info' }, h('b', {}, 'Delivery apps'), (me.apps || []).join(', ')),
          h('button', { class: 'ghost full', onclick: () => { clearInterval(timer); joinForms(code, room, box, setRoom, me); } }, '✏️ Edit details')),
        logout);
      return;
    }
    const mine = me.slot;
    const grid = h('div', { class: 'grid' }, ...Array.from({ length: room.cards }, (_, i) => {
      const taken = room.taken.includes(i), isMine = mine === i;
      return h('button', { class: 'card' + (taken && !isMine ? ' taken' : '') + (isMine ? ' mine' : ''), disabled: mine !== null ? !isMine : taken, 'aria-label': 'Card ' + (i + 1), onclick: () => openCard(i) },
        h('span', { class: 'num' }, i + 1));
    }));
    box.replaceChildren(...[
      finale(room),
      h('div', { class: 'panel' }, h('h2', {}, mine === null ? `Pick a card, ${me.name}` : 'Your card'),
        h('p', { class: 'hint' }, mine === null
          ? 'Each card hides a name. Choose one. You can only pick once.'
          : 'You already picked. Tap your glowing card to see your giftee again.'), grid),
      logout].filter(Boolean));
  };
  const openCard = (i) => {
    const mineAlready = me.slot !== null;
    const btn = h('button', { class: 'gold' }, '🎁 Reveal');
    const e = errBox();
    const ov = h('div', { class: 'ov', onclick: (ev) => { if (ev.target === ov) ov.remove(); } },
      h('div', { class: 'tagcard' },
        h('div', { class: 'flip' }, h('div', { class: 'card' }, h('span', { class: 'num' }, i + 1))),
        h('small', {}, mineAlready ? 'Your card' : `Card ${i + 1}`),
        h('p', { style: 'margin:8px 0 4px;color:#555;font-size:14px' }, mineAlready ? 'Reveal your giftee again?' : 'Ready to find out who you are gifting?'),
        e, btn, h('button', { class: 'ghost', style: 'color:#8f0a20;border-color:#ccc', onclick: () => ov.remove() }, 'Cancel')));
    btn.onclick = () => busy(btn, e, async () => {
      const r = await api('reveal', { code, id: me.id, pin: sess.pin, slot: i });
      me.slot = r.slot; room = r.room; setRoom(room); showGiftee(ov, r.giftee); paint(); confetti();
    });
    document.body.append(ov);
  };
  const showGiftee = (ov, g) => {
    let mapLink = null;
    try { const u = new URL(g.mapUrl); if (/^https?:$/.test(u.protocol)) mapLink = u.toString(); } catch {}
    const tel = g.phone.replace(/[^\d+]/g, '');
    const row = (label, value, text) => h('div', { class: 'info' },
      h('div', { class: 'top' }, h('b', {}, label), h('button', { class: 'mini', onclick: () => copy(text) }, '📋 Copy')),
      value);
    const all = ['Name: ' + g.name, 'Phone: ' + g.phone, 'Address: ' + g.address, 'Location: ' + (mapLink || g.mapUrl), 'Delivery apps: ' + (g.apps || []).join(', ')].join('\n');
    const save = () => {
      const a = h('a', { href: URL.createObjectURL(new Blob([all + '\n'], { type: 'text/plain' })), download: 'Secret Santa - ' + g.name.replace(/[^\p{L}\p{N} ]/gu, '') + '.txt' });
      document.body.append(a); a.click(); a.remove();
    };
    ov.firstChild.replaceChildren(...[
      g.photo && h('img', { class: 'avatar', src: g.photo, alt: g.name }),
      h('small', {}, 'You are Secret Santa for'),
      h('div', { class: 'who' }, g.name),
      row('Phone', h('a', { href: 'tel:' + tel, style: 'color:#8f0a20' }, g.phone), g.phone),
      row('Address', g.address, g.address),
      mapLink && row('Location link', h('a', { href: mapLink, target: '_blank', rel: 'noopener noreferrer', style: 'color:#146a44;word-break:break-all' }, mapLink), mapLink),
      h('div', { class: 'info' }, h('b', {}, 'Delivery apps there'), (g.apps || []).join(', ')),
      mapLink && h('a', { class: 'btn green', href: mapLink, target: '_blank', rel: 'noopener noreferrer' }, '📍 Open location'),
      h('button', { onclick: () => copy(all) }, '📋 Copy all details'),
      h('button', { onclick: save }, '⬇️ Download details'),
      g.photo && h('a', { class: 'btn', href: g.photo, download: 'photo.jpg' }, '🖼️ Save photo'),
      h('button', { class: 'ghost', style: 'color:#555;border-color:#ccc', onclick: () => ov.remove() }, 'Close'),
      h('p', { class: 'secret' }, '🤫 Shh. Keep it a secret until gift day!'),
    ].filter(Boolean));
  };
  paint();
  timer = setInterval(async () => {
    if (document.querySelector('.ov')) return;
    try { const d = await api('login', { code, id: sess.id, pin: sess.pin }); const changed = JSON.stringify(d.room.taken) !== JSON.stringify(room.taken) || d.room.phase !== room.phase || d.room.people.length !== room.people.length; me = d.me; room = d.room; if (changed || room.phase === 'joining') { if (!document.activeElement || document.activeElement === document.body) paint(); } } catch {}
  }, 5000);
}

route();
