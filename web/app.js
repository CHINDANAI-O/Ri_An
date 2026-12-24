// Screens, storage and input. All quiz logic lives in the Rust module.

const $app = document.getElementById('app');
const $status = document.getElementById('status');

// ---------- Rust bridge ----------
let wasm;
async function loadEngine() {
  const res = await fetch('ri_an.wasm', { cache: 'no-cache' });
  if (!res.ok) throw new Error(`ri_an.wasm: ${res.status}`);
  wasm = (await WebAssembly.instantiate(await res.arrayBuffer())).instance.exports;
}
function rust(cmd, args = {}) {
  const input = new TextEncoder().encode(JSON.stringify({ cmd, ...args }));
  const ptr = wasm.alloc(input.length);
  new Uint8Array(wasm.memory.buffer, ptr, input.length).set(input);
  const packed = BigInt.asUintN(64, wasm.call(ptr, input.length));
  const outPtr = Number(packed >> 32n), outLen = Number(packed & 0xffffffffn);
  const text = new TextDecoder().decode(new Uint8Array(wasm.memory.buffer, outPtr, outLen));
  wasm.dealloc(outPtr, outLen);
  const reply = JSON.parse(text);
  if ('error' in reply) throw new Error(reply.error);
  return reply.ok;
}

// ---------- Saved on this device ----------
const store = {
  get(key, fallback) {
    try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; }
  },
  set(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* private mode: keep in memory */ }
  },
};
const saved = store.get('rian.bookmarks', []);
let bookmarks = Array.isArray(saved) ? saved.filter((id) => typeof id === 'string') : [];

const THEMES = { dark: ['Dark', '#0f1830'], light: ['Light', '#eef5fb'], vintage: ['Vintage', '#ead9b5'] };
function setTheme(theme) {
  document.documentElement.dataset.theme = theme;
  document.querySelector('meta[name=theme-color]').content = THEMES[theme][1];
  try { localStorage.setItem('rian.theme', theme); } catch { /* not saved */ }
}

// ---------- Small DOM helpers ----------
function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...children.flat().filter((c) => c != null && c !== false));
  return el;
}
function icon(path) {
  const span = h('span', { style: 'display:contents' });
  span.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${path}"/></svg>`;
  return span;
}
const ICON = {
  close: 'M6 6l12 12M18 6L6 18',
  back: 'M15 5l-7 7 7 7',
  bookmark: 'M6 3h12v18l-6-4.5L6 21z',
};
function show(...nodes) {
  $app.replaceChildren(...nodes.filter(Boolean));
  window.scrollTo(0, 0);
  $app.querySelector('[data-focus]')?.focus({ preventScroll: true });
}
function segments(label, options, current, onPick, cls = '') {
  const group = h('div', { class: `segments ${cls}`, role: 'group', 'aria-label': label });
  for (const [value, text] of options) {
    group.append(h('button', {
      type: 'button', 'aria-pressed': String(value === current),
      onclick: (e) => {
        for (const b of group.children) b.setAttribute('aria-pressed', String(b === e.currentTarget));
        onPick(value);
      },
    }, text));
  }
  return group;
}
function bookmarkButton(item, onChange) {
  const on = () => bookmarks.includes(item.id);
  const btn = h('button', {
    type: 'button', class: 'icon-btn', 'aria-label': `Bookmark ${item.jp}`, 'aria-pressed': String(on()),
    onclick: () => {
      bookmarks = on() ? bookmarks.filter((id) => id !== item.id) : [item.id, ...bookmarks];
      store.set('rian.bookmarks', bookmarks);
      btn.setAttribute('aria-pressed', String(on()));
      $status.textContent = on() ? 'บันทึก Bookmark แล้ว' : 'ลบ Bookmark แล้ว';
      onChange?.();
    },
  }, icon(ICON.bookmark));
  return btn;
}
const ja = (tag, text, props = {}) => h(tag, { lang: 'ja', ...props }, text);
// Rust sends one string per word ("ta be ru"); words get a wider gap than syllables.
const romaji = (words, cls) => h('dd', { class: `romaji ${cls ?? ''}` },
  words.flatMap((w, i) => (i ? [' ', h('span', {}, w)] : [h('span', {}, w)])));
// Keep ๆ on the same line as the word it repeats.
const thai = (text) => text.replaceAll(' ๆ', '\u00a0ๆ');
const facts = (item) => h('dl', { class: 'facts' },
  h('div', {}, h('dt', {}, 'Romaji'), romaji(item.romaji)),
  item.polite && h('div', {}, h('dt', {}, 'รูปสุภาพ'), ja('dd', item.polite), romaji(item.polite_romaji, 'sub')),
  h('div', {}, h('dt', {}, 'คำแปล'), h('dd', {}, thai(item.th))));
const itemRow = (item, onChange) => h('li', {},
  h('details', {}, h('summary', {}, ja('strong', item.jp), h('span', {}, `${item.level}, แตะเพื่อดูเฉลย`)), facts(item)),
  bookmarkButton(item, onChange));

// ---------- Screens ----------
// Moon or sun, Fuji, mist and seigaiha waves; the theme supplies the colours.
function scene() {
  const waves = [];
  for (let row = 0; row < 6; row++) {
    for (let x = row % 2 ? 0 : 22; x <= 422; x += 44) {
      for (const [i, r] of [22, 16, 10, 4].entries()) {
        waves.push(`<circle cx="${x}" cy="${236 + row * 11}" r="${r}" class="${i % 2 ? 'foam' : 'wave'}"/>`);
      }
    }
  }
  const el = h('div', { class: 'scene', 'aria-hidden': 'true' });
  el.innerHTML = `<svg viewBox="0 0 400 270" preserveAspectRatio="xMidYMax slice">
    <circle cx="256" cy="84" r="50" class="disc"/>
    <path class="mist" d="M20 74h96M52 88h112M300 62h84M262 76h70"/>
    <path class="fuji" d="M-10 240C70 214 122 158 158 118q6-6 13-3l9 3 9-3q7-3 13 3c36 40 96 96 208 122z"/>
    <path class="snow" d="M128 150c12-12 22-23 30-32q6-6 13-3l9 3 9-3q7-3 13 3c8 9 18 20 29 31l-15-4-11 13-13-12-13 15-12-15-13 11-9-11z"/>
    <path class="mist" d="M-10 190h120M40 204h110M262 186h150M236 200h96"/>
    ${waves.join('')}
  </svg>`;
  return el;
}

function home() {
  show(h('div', { class: 'home' },
    scene(),
    h('header', { class: 'brand' },
      h('h1', { tabindex: -1, 'data-focus': true }, 'Ri An ', ja('span', 'リアン')),
      h('p', {}, 'ทายคำศัพท์ 5 ข้อ และประโยค 5 ข้อ ระดับ N5\u2060–\u2060N3')),
    h('div', { class: 'stack' },
      h('button', { class: 'btn primary', type: 'button', onclick: startRound }, 'Start'),
      h('button', { class: 'btn', type: 'button', onclick: () => bookmarkScreen() }, `Bookmark (${bookmarks.length})`)),
    segments('ธีม', Object.entries(THEMES).map(([k, [label]]) => [k, label]),
      document.documentElement.dataset.theme, setTheme)));
}

let marks = [];
function startRound() {
  marks = [];
  const [hi, lo] = crypto.getRandomValues(new Uint32Array(2));
  question(rust('start', { seed: (hi % 2 ** 21) * 2 ** 32 + lo }));
}

function question(q) {
  const cells = Array.from({ length: q.total }, (_, i) =>
    h('i', { class: marks[i] ?? (i === q.number - 1 ? 'now' : null) }));
  const buttons = q.choices.map((text, i) =>
    h('button', { class: 'choice', type: 'button', onclick: () => answer(i) }, h('span', {}, thai(text))));
  const choices = h('div', { class: 'choices' }, buttons);
  const kind = q.kind === 'word' ? 'คำศัพท์' : 'ประโยค';

  function answer(picked) {
    const top = play.offsetTop;
    const r = rust('answer', { choice: picked });
    marks.push(r.is_correct ? 'good' : 'bad');
    cells[q.number - 1].className = marks.at(-1);
    buttons.forEach((b, i) => {
      b.disabled = true;
      if (i === r.correct) { b.classList.add('good'); b.append(h('b', {}, '○ ถูก')); }
      else if (i === picked) { b.classList.add('bad'); b.append(h('b', {}, '✕ ผิด')); }
      else b.remove(); // Make room for the answer on small screens.
    });
    const next = h('button', {
      class: 'btn primary', type: 'button',
      onclick: () => (r.last ? results() : question(rust('next'))),
    }, r.last ? 'ดูผลคะแนน' : 'ข้อถัดไป');
    const verdict = r.is_correct ? 'ถูกต้อง' : 'ยังไม่ถูก';
    const panel = h('section', { class: 'answer', 'aria-label': 'เฉลย' },
      h('div', { class: 'answer-head' },
        h('p', { class: `verdict ${marks.at(-1)}` }, verdict), bookmarkButton(r.item)),
      facts(r.item));
    choices.after(panel, h('div', { class: 'next' }, next));
    // Hold the card where it was; move it up only if the answer needs the room.
    play.style.marginTop = '0';
    const start = play.offsetTop;
    const room = $app.clientHeight - parseFloat(getComputedStyle($app).paddingBottom) - start - play.offsetHeight;
    play.style.marginTop = `${Math.max(0, Math.min(top - start, room))}px`;
    $status.textContent = `${verdict} ${r.item.romaji.join(' ')} แปลว่า ${r.item.th}`;
    next.focus({ preventScroll: true });
    panel.scrollIntoView({ block: 'nearest' });
  }

  const play = h('div', { class: 'middle' },
    h('div', { class: 'card' },
      h('div', { class: 'meta' }, h('span', {}, `${kind}นี้แปลว่าอะไร`), h('span', { class: 'level' }, q.level)),
      ja('h1', q.jp, { class: `prompt ${q.kind}`, tabindex: -1, 'data-focus': true })),
    choices);

  show(
    h('header', { class: 'bar' },
      h('button', {
        class: 'icon-btn', type: 'button', 'aria-label': 'ออกจากรอบนี้',
        onclick: () => { if (confirm('ออกจากรอบนี้ไหม คะแนนรอบนี้จะไม่ถูกเก็บ')) home(); },
      }, icon(ICON.close)),
      h('div', { class: 'progress', 'aria-hidden': 'true' }, cells),
      h('span', { class: 'score' }, `${q.number}/${q.total}`)),
    play);
}

function results() {
  const s = rust('summary');
  const praise = s.score === s.total ? 'เก่งมาก ถูกทุกข้อเลย'
    : s.score >= 7 ? 'ทำได้ดีมาก' : s.score >= 4 ? 'ทำได้ดี ทบทวนอีกนิด' : 'ค่อย ๆ จำไปทีละคำนะ';
  show(h('div', { class: 'middle' },
    h('header', { class: 'result' },
      h('p', { class: 'big' }, String(s.score), h('small', {}, `/${s.total}`)),
      h('h1', { tabindex: -1, 'data-focus': true }, praise),
      h('p', {}, `คำศัพท์ ${s.words}/${s.per_kind}, ประโยค ${s.sentences}/${s.per_kind}`)),
    s.missed.length > 0 && h('section', {},
      h('h2', { class: 'section-title' }, 'ข้อที่ควรทบทวน'),
      h('ul', { class: 'list' }, s.missed.map((i) => itemRow(i)))),
    h('div', { class: 'stack' },
      h('button', { class: 'btn primary', type: 'button', onclick: startRound }, 'เล่นอีกรอบ'),
      h('button', { class: 'btn', type: 'button', onclick: home }, 'กลับหน้าแรก'))));
}

function bookmarkScreen() {
  const body = h('div', { style: 'flex:1;display:flex;flex-direction:column' });
  let filter = 'all';
  // Removed rows stay visible until the list is redrawn, so a mis-tap can be undone.
  const draw = () => {
    const items = rust('items', { ids: bookmarks }).filter((i) => filter === 'all' || i.kind === filter);
    body.replaceChildren(items.length
      ? h('ul', { class: 'list' }, items.map((i) => itemRow(i)))
      : h('p', { class: 'empty' }, bookmarks.length
        ? 'ยังไม่มีรายการในหมวดนี้'
        : 'ยังไม่มี Bookmark แตะรูปที่คั่นหนังสือตอนดูเฉลยเพื่อเก็บไว้ทบทวน'));
  };
  draw();
  show(
    h('header', { class: 'bar' },
      h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'กลับหน้าแรก', onclick: home }, icon(ICON.back)),
      h('h1', { tabindex: -1, 'data-focus': true }, 'Bookmark')),
    segments('กรองรายการ', [['all', 'ทั้งหมด'], ['word', 'คำศัพท์'], ['sentence', 'ประโยค']], filter,
      (v) => { filter = v; draw(); }, 'filter'),
    body);
}

// ---------- Start ----------
try { localStorage.removeItem('rian.name'); } catch { /* names are no longer used */ }
setTheme(document.documentElement.dataset.theme);
try {
  await loadEngine();
  home();
} catch (e) {
  console.error(e);
  show(h('div', { class: 'empty' },
    h('p', {}, 'โหลดเว็บไม่สำเร็จ ลองเช็กอินเทอร์เน็ตแล้วโหลดใหม่'),
    h('button', { class: 'btn primary', type: 'button', style: 'margin-top:16px', onclick: () => location.reload() }, 'โหลดใหม่')));
}
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
