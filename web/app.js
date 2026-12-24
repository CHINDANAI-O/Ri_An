// Screens, storage and input. All quiz logic lives in the Rust module.

const $app = document.getElementById('app');
const $status = document.getElementById('status');

// ---------- Rust bridge ----------
let wasm;
async function loadEngine() {
  const res = await fetch('ri_an.wasm');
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
let name = String(store.get('rian.name', ''));
const saved = store.get('rian.bookmarks', []);
let bookmarks = Array.isArray(saved) ? saved.filter((id) => typeof id === 'string') : [];

const THEMES = { dark: ['Dark', '#131a27'], light: ['Light', '#f3f6fa'], vintage: ['Vintage', '#e8d9b8'] };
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
const facts = (item) => h('dl', { class: 'facts' },
  h('div', {}, h('dt', {}, 'Romaji'), h('dd', {}, item.romaji)),
  item.polite && h('div', {}, h('dt', {}, 'รูปสุภาพ'), ja('dd', item.polite), h('dd', {}, item.polite_romaji)),
  h('div', {}, h('dt', {}, 'คำแปล'), h('dd', {}, item.th)));
const itemRow = (item, onChange) => h('li', {},
  h('details', {}, h('summary', {}, ja('strong', item.jp), h('span', {}, `${item.level}, แตะเพื่อดูเฉลย`)), facts(item)),
  bookmarkButton(item, onChange));

// ---------- Screens ----------
function home() {
  const error = h('p', { class: 'error', id: 'name-error', role: 'alert' });
  const input = h('input', {
    id: 'name', name: 'name', maxlength: 24, autocomplete: 'nickname', enterkeyhint: 'go',
    'aria-describedby': 'name-error', value: name, oninput: () => { error.textContent = ''; },
  });
  const form = h('form', {
    class: 'stack',
    onsubmit: (e) => {
      e.preventDefault();
      const value = input.value.trim();
      if (!value) {
        error.textContent = 'ใส่ชื่อก่อนเริ่มนะ';
        input.focus();
        return;
      }
      name = value;
      store.set('rian.name', name);
      startRound();
    },
  },
  h('div', { class: 'field' }, h('label', { for: 'name' }, 'ชื่อของคุณ'), input, error),
  h('button', { class: 'btn primary' }, 'Start'),
  h('button', { class: 'btn', type: 'button', onclick: () => bookmarkScreen() }, `Bookmark (${bookmarks.length})`));

  show(h('div', { class: 'home' },
    h('header', { class: 'brand' },
      ja('div', 'リアン', { class: 'seal', 'aria-hidden': 'true' }),
      h('div', {}, h('h1', { tabindex: -1, 'data-focus': true }, 'Ri An'),
        h('p', {}, 'ทายคำศัพท์ 5 ข้อ และประโยค 5 ข้อ ระดับ N5\u2060–\u2060N3'))),
    form,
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
    h('button', { class: 'choice', type: 'button', onclick: () => answer(i) }, h('span', {}, text)));
  const choices = h('div', { class: 'choices' }, buttons);
  const kind = q.kind === 'word' ? 'คำศัพท์' : 'ประโยค';

  function answer(picked) {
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
    $status.textContent = `${verdict} ${r.item.romaji} แปลว่า ${r.item.th}`;
    next.focus({ preventScroll: true });
    panel.scrollIntoView({ block: 'nearest' });
  }

  show(
    h('header', { class: 'bar' },
      h('button', {
        class: 'icon-btn', type: 'button', 'aria-label': 'ออกจากรอบนี้',
        onclick: () => { if (confirm('ออกจากรอบนี้ไหม คะแนนรอบนี้จะไม่ถูกเก็บ')) home(); },
      }, icon(ICON.close)),
      h('div', { class: 'progress', 'aria-hidden': 'true' }, cells),
      h('span', { class: 'score' }, `${q.number}/${q.total}`)),
    h('div', { class: 'meta' }, h('span', {}, `${kind}นี้แปลว่าอะไร`), h('span', {}, q.level)),
    ja('h1', q.jp, { class: `prompt ${q.kind}`, tabindex: -1, 'data-focus': true }),
    choices);
}

function results() {
  const s = rust('summary');
  const praise = s.score === s.total ? 'เก่งมาก ถูกทุกข้อเลย'
    : s.score >= 7 ? 'ทำได้ดีมาก' : s.score >= 4 ? 'ทำได้ดี ทบทวนอีกนิด' : 'ค่อย ๆ จำไปทีละคำนะ';
  show(
    h('header', { class: 'result' },
      h('h1', { tabindex: -1, 'data-focus': true }, `${name} ${praise}`),
      h('p', { class: 'big' }, String(s.score), h('small', {}, ` / ${s.total}`)),
      h('p', {}, `คำศัพท์ ${s.words}/${s.per_kind}, ประโยค ${s.sentences}/${s.per_kind}`)),
    s.missed.length > 0 && h('section', {},
      h('h2', { class: 'section-title' }, 'ข้อที่ควรทบทวน'),
      h('ul', { class: 'list' }, s.missed.map((i) => itemRow(i)))),
    h('div', { class: 'stack', style: 'margin-top:auto' },
      h('button', { class: 'btn primary', type: 'button', onclick: startRound }, 'เล่นอีกรอบ'),
      h('button', { class: 'btn', type: 'button', onclick: home }, 'กลับหน้าแรก')));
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
