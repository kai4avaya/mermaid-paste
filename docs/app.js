// Shared by the GitHub Pages site and the browser extensions.
const SITE = 'https://kai4avaya.github.io/mermaid-paste/';
const STORE = 'mermaid-paste';
const THEMES = ['default', 'neutral', 'dark', 'forest', 'base'];

const EXAMPLES = {
  Flowchart: `flowchart TD
    A[Paste a diagram] --> B{Does it parse?}
    B -->|Yes| C[See it rendered]
    B -->|No| D[Read the error]
    D --> A
    C --> E[Save or share it]`,
  Sequence: `sequenceDiagram
    participant U as User
    participant A as App
    participant D as Database
    U->>A: Sign in
    A->>D: Look up account
    D-->>A: Account found
    A-->>U: Welcome back`,
  Class: `classDiagram
    Animal <|-- Duck
    Animal <|-- Fish
    Animal : +int age
    Animal : +isMammal() bool
    class Duck {
      +String beakColor
      +swim()
    }`,
  State: `stateDiagram-v2
    [*] --> Draft
    Draft --> Review: submit
    Review --> Draft: request changes
    Review --> Published: approve
    Published --> [*]`,
  'Entity relationship': `erDiagram
    CUSTOMER ||--o{ ORDER : places
    ORDER ||--|{ LINE_ITEM : contains
    PRODUCT ||--o{ LINE_ITEM : "ordered in"`,
  Gantt: `gantt
    title Release plan
    dateFormat YYYY-MM-DD
    section Build
    Design      :a1, 2026-01-05, 5d
    Implement   :a2, after a1, 10d
    section Ship
    Test        :a3, after a2, 5d
    Release     :milestone, after a3, 0d`,
  Pie: `pie title Time spent
    "Building" : 45
    "Reviewing" : 25
    "Meetings" : 30`,
  Mindmap: `mindmap
  root((Launch))
    Product
      Scope
      Quality
    Marketing
      Site
      Email`
};

const $ = (id) => document.getElementById(id);
const code = $('code'), stage = $('stage'), preview = $('preview'), errorBox = $('error');
const mermaid = globalThis.mermaid;

// ---- Share links: "#pako:<base64url(deflate(JSON))>", the format mermaid.live uses ----

const toBase64 = (bytes) => {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
};
const toBase64Url = (bytes) => toBase64(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const fromBase64Url = (s) =>
  Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const pipe = async (bytes, transform) =>
  new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(transform)).arrayBuffer());

async function encodeState(state) {
  const json = JSON.stringify({ code: state.code, mermaid: JSON.stringify({ theme: state.theme }), updateDiagram: true });
  return 'pako:' + toBase64Url(await pipe(new TextEncoder().encode(json), new CompressionStream('deflate')));
}

async function decodeState(hash) {
  const [, kind, data] = hash.match(/^#?(?:(pako|base64):)?(.+)$/s) ?? [];
  if (!data) return null;
  let bytes = fromBase64Url(data);
  if (kind === 'pako') bytes = await pipe(bytes, new DecompressionStream('deflate'));
  const state = JSON.parse(new TextDecoder().decode(bytes));
  if (typeof state.code !== 'string') throw new Error('No diagram in link');
  let config = state.mermaid;
  try { if (typeof config === 'string') config = JSON.parse(config); } catch { config = null; }
  return { code: state.code, theme: THEMES.includes(config?.theme) ? config.theme : 'default' };
}

// ---- Rendering ----

const view = { x: 0, y: 0, k: 1, w: 0, h: 0, auto: true };
let current = null; // { svg, dark } of the last good render
let renderId = 0;

// Accept Markdown: use the first ```mermaid block if there is one.
function extractDiagram(text) {
  const fence = text.match(/^[ \t]*(`{3,}|~{3,}|:{3,})[ \t]*mermaid[^\n]*\n([\s\S]*?)(?:^[ \t]*\1|$(?![\s\S]))/m);
  return (fence ? fence[2] : text).trim();
}

let queue = Promise.resolve();
const render = () => {
  const id = ++renderId;
  queue = queue.then(() => (id === renderId ? doRender(id) : undefined));
  return queue;
};

async function doRender(id) {
  const source = extractDiagram(code.value);
  const theme = $('theme').value;
  preview.classList.toggle('on-dark', theme === 'dark');
  preview.classList.toggle('on-light', theme !== 'dark');
  $('empty').hidden = !!source;
  if (!source) {
    stage.replaceChildren();
    current = null;
    return showError(null);
  }
  try {
    // 'strict' matters: share links carry code written by other people.
    mermaid.initialize({ startOnLoad: false, securityLevel: 'strict', theme, suppressErrorRendering: true });
    const { svg } = await mermaid.render(`diagram-${id}`, source);
    if (id !== renderId) return;
    stage.innerHTML = svg;
    const el = stage.querySelector('svg');
    const box = el.viewBox.baseVal;
    view.w = box?.width || el.getBoundingClientRect().width / view.k;
    view.h = box?.height || el.getBoundingClientRect().height / view.k;
    el.setAttribute('width', view.w);
    el.setAttribute('height', view.h);
    current = { el, dark: theme === 'dark' };
    if (view.auto) fit();
    showError(null);
  } catch (e) {
    if (id !== renderId) return;
    document.getElementById(`ddiagram-${id}`)?.remove();
    showError(e?.message || String(e));
  }
}

function showError(message) {
  errorBox.hidden = !message;
  errorBox.textContent = message ?? '';
  stage.classList.toggle('stale', !!message);
  $('png').disabled = $('svg').disabled = !current || !!message;
}

// ---- Pan and zoom ----

const applyView = () => { stage.style.transform = `translate(${view.x}px, ${view.y}px) scale(${view.k})`; };

function fit() {
  if (!view.w || !view.h) return;
  const { clientWidth: W, clientHeight: H } = preview;
  view.k = Math.max(0.02, Math.min((W - 48) / view.w, (H - 48) / view.h, 2));
  view.x = (W - view.w * view.k) / 2;
  view.y = (H - view.h * view.k) / 2;
  view.auto = true;
  applyView();
}

function zoomAt(factor, px = preview.clientWidth / 2, py = preview.clientHeight / 2) {
  const k = Math.min(20, Math.max(0.02, view.k * factor));
  view.x = px - (px - view.x) * (k / view.k);
  view.y = py - (py - view.y) * (k / view.k);
  view.k = k;
  view.auto = false;
  applyView();
}

preview.addEventListener('wheel', (e) => {
  e.preventDefault();
  const r = preview.getBoundingClientRect();
  const delta = e.deltaMode === 1 ? e.deltaY * 20 : e.deltaY;
  zoomAt(Math.exp(-Math.max(-150, Math.min(150, delta)) * 0.002), e.clientX - r.left, e.clientY - r.top);
}, { passive: false });

const pointers = new Map();
preview.addEventListener('pointerdown', (e) => {
  if (e.button !== 0 || e.target.closest('.zoom, a')) return;
  preview.setPointerCapture(e.pointerId);
  pointers.set(e.pointerId, [e.clientX, e.clientY]);
  preview.classList.add('dragging');
});
preview.addEventListener('pointermove', (e) => {
  const from = pointers.get(e.pointerId);
  if (!from) return;
  const other = [...pointers].find(([id]) => id !== e.pointerId)?.[1];
  if (other) {
    const r = preview.getBoundingClientRect();
    const before = Math.hypot(from[0] - other[0], from[1] - other[1]) || 1;
    const after = Math.hypot(e.clientX - other[0], e.clientY - other[1]);
    zoomAt(after / before, (e.clientX + other[0]) / 2 - r.left, (e.clientY + other[1]) / 2 - r.top);
  } else {
    view.x += e.clientX - from[0];
    view.y += e.clientY - from[1];
    view.auto = false;
    applyView();
  }
  pointers.set(e.pointerId, [e.clientX, e.clientY]);
});
const endPan = (e) => {
  pointers.delete(e.pointerId);
  if (!pointers.size) preview.classList.remove('dragging');
};
preview.addEventListener('pointerup', endPan);
preview.addEventListener('pointercancel', endPan);
$('zoom-in').onclick = () => zoomAt(1.25);
$('zoom-out').onclick = () => zoomAt(0.8);
$('zoom-fit').onclick = fit;
new ResizeObserver(() => view.auto && fit()).observe(preview);

// ---- Splitter ----

const split = $('split');
let splitPct = 36;
const setSplit = (pct) => {
  splitPct = Math.min(80, Math.max(12, pct));
  $('main').style.setProperty('--split', `${splitPct}%`);
};
split.addEventListener('pointerdown', (e) => { e.preventDefault(); split.setPointerCapture(e.pointerId); });
split.addEventListener('pointermove', (e) => {
  if (split.hasPointerCapture(e.pointerId)) setSplit((e.clientX / innerWidth) * 100);
});
split.addEventListener('keydown', (e) => {
  if (e.key === 'ArrowLeft') setSplit(splitPct - 2);
  if (e.key === 'ArrowRight') setSplit(splitPct + 2);
});

// ---- Export and share ----

let toastTimer;
function toast(message) {
  $('toast').textContent = message;
  $('toast').classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $('toast').classList.remove('show'), 2500);
}

function download(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}

const svgText = () => new XMLSerializer().serializeToString(current.el);

async function pngBlob(maxSide = 16000) {
  const img = new Image();
  // A data: URL, because blob: URLs taint the canvas in Chrome when labels are HTML.
  await new Promise((ok, fail) => {
    img.onload = ok; // img.decode() can stall in a background tab
    img.onerror = () => fail(new Error('Could not draw the diagram'));
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svgText());
  });
  const pad = 16;
  const scale = Math.min(3, maxSide / Math.max(view.w + pad * 2, view.h + pad * 2));
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil((view.w + pad * 2) * scale);
  canvas.height = Math.ceil((view.h + pad * 2) * scale);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = current.dark ? '#1b1e26' : '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(img, pad * scale, pad * scale, view.w * scale, view.h * scale);
  return new Promise((ok, fail) => canvas.toBlob((b) => (b ? ok(b) : fail(new Error('Empty image'))), 'image/png'));
}

$('svg').onclick = () => download(new Blob([svgText()], { type: 'image/svg+xml' }), 'diagram.svg');
$('png').onclick = async () => {
  try { download(await pngBlob(), 'diagram.png'); }
  catch { toast('Could not make a PNG. Try Save SVG.'); }
};
$('share').onclick = async () => {
  const url = SITE + '#' + (await encodeState({ code: code.value, theme: $('theme').value }));
  try {
    await navigator.clipboard.writeText(url);
    toast('Link copied. The diagram is stored in the link itself.');
  } catch {
    prompt('Copy this link:', url);
  }
};

// ---- State ----

// The open diagram and a list of recent ones live in localStorage, so both survive a restart.
const RECENT = STORE + '-recent';
const MAX_RECENT = 30;
let docId = crypto.randomUUID();
const newDoc = () => { docId = crypto.randomUUID(); };

const readRecent = () => {
  try {
    const list = JSON.parse(localStorage.getItem(RECENT));
    return Array.isArray(list) ? list.filter((d) => typeof d?.code === 'string') : [];
  } catch { return []; }
};

function save({ remember = true } = {}) {
  const doc = { id: docId, code: code.value, theme: $('theme').value };
  try {
    localStorage.setItem(STORE, JSON.stringify(doc));
    if (!remember || !doc.code.trim()) return;
    const others = readRecent().filter((d) => d.id !== docId && d.code.trim() !== doc.code.trim());
    localStorage.setItem(RECENT, JSON.stringify([{ ...doc, at: Date.now() }, ...others].slice(0, MAX_RECENT)));
  } catch { /* storage blocked or full */ }
  listRecent();
}

function describe({ code, at }) {
  const text = extractDiagram(code);
  const title = text.match(/^\s*(?:pie\s+|gantt\s+)?(?:showData\s+)?title:?\s+(.+)$/m)?.[1];
  const name = (title ?? text.replace(/\s+/g, ' ')).slice(0, 48);
  return `${name} (${new Date(at).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })})`;
}

function listRecent() {
  const docs = readRecent();
  const menu = $('recent');
  menu.replaceChildren(new Option(docs.length ? 'Open…' : 'None yet', ''), ...docs.map((d) => new Option(describe(d), d.id)));
  if (docs.length) menu.add(new Option('Clear this list', 'clear'));
  menu.disabled = !docs.length;
}

function setState(state) {
  docId = state.id ?? crypto.randomUUID();
  code.value = state.code;
  if (THEMES.includes(state.theme)) $('theme').value = state.theme;
  view.auto = true;
  return render();
}

// Replacing everything starts a new diagram, so the previous one stays under Recent.
code.addEventListener('beforeinput', () => {
  if (code.selectionStart === 0 && code.selectionEnd === code.value.length) newDoc();
});

let typing;
code.addEventListener('input', () => {
  save();
  clearTimeout(typing);
  typing = setTimeout(render, 250);
});
code.addEventListener('paste', (e) => {
  // Pasting a mermaid.live or Mermaid Paste link opens the diagram inside it.
  const link = e.clipboardData.getData('text').trim().match(/^https?:\/\/\S+#((?:pako|base64):[\w+/=-]+)$/);
  view.auto = true;
  if (!link) return;
  e.preventDefault();
  decodeState(link[1]).then((s) => setState(s).then(() => save()), () => toast('That link has no readable diagram.'));
});
code.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') return code.blur(); // lets keyboard users leave, since Tab indents
  if (e.key !== 'Tab' || e.shiftKey) return;
  e.preventDefault();
  code.setRangeText('    ', code.selectionStart, code.selectionEnd, 'end');
  code.dispatchEvent(new Event('input'));
});
$('theme').onchange = () => { save({ remember: readRecent().some((d) => d.id === docId) }); render(); };
for (const name of Object.keys(EXAMPLES)) $('example').add(new Option(name, name));
$('example').onchange = (e) => {
  if (!e.target.value) return;
  setState({ code: EXAMPLES[e.target.value] });
  save({ remember: false }); // an untouched example is not the user's work
  e.target.value = '';
};
$('recent').onfocus = listRecent; // another tab may have added to it
$('recent').onchange = (e) => {
  const id = e.target.value;
  e.target.value = '';
  if (id === 'clear') {
    if (confirm('Clear the list of recent diagrams?')) localStorage.removeItem(RECENT);
    return listRecent();
  }
  const doc = readRecent().find((d) => d.id === id);
  if (doc) { setState(doc); save(); }
};
$('new').onclick = () => {
  setState({ code: '' });
  save({ remember: false });
  code.focus();
};

// ---- Agent bridge: a local MCP server (mcp/) sends work here. Off until the user turns it on. ----

const BRIDGE = 'http://127.0.0.1:41731';
const AGENT = STORE + '-agent';
const clientId = crypto.randomUUID();
let events = null, retry, agentOn = false;

const post = (path, body = {}) => fetch(`${BRIDGE}${path}?client=${clientId}`, {
  method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body)
}).catch(() => {});

function showAgent(state) {
  $('agent').dataset.state = state;
  $('agent').textContent = `Agent: ${state}`;
  $('agent-toggle').textContent = agentOn ? 'Turn off' : 'Turn on';
  $('agent-status').textContent = {
    off: 'The connection is off.',
    waiting: 'On. Waiting for an agent to start the server.',
    connected: 'Connected. Ask your agent to draw a diagram.'
  }[state];
}

function connect() {
  clearTimeout(retry);
  events?.close();
  events = null;
  if (!agentOn) return showAgent('off');
  if ($('agent').dataset.state !== 'waiting') showAgent('waiting');
  const source = events = new EventSource(`${BRIDGE}/events?client=${clientId}`);
  source.onopen = () => {
    showAgent('connected');
    if (document.hasFocus()) post('/active');
  };
  source.onmessage = async (e) => {
    const { request, ...job } = JSON.parse(e.data);
    post('/result', { request, result: await runJob(job) });
  };
  source.onerror = () => {
    source.close();
    if (source !== events) return;
    if ($('agent').dataset.state !== 'waiting') showAgent('waiting');
    retry = setTimeout(connect, 3000);
  };
}

async function runJob({ op, id, code: source, theme, image }) {
  if (op === 'render') {
    await setState({ id, code: source, theme });
    save();
    toast('Diagram updated by your agent');
  } else {
    await render(); // settle any edit still waiting on the typing delay
  }
  const error = errorBox.hidden ? null : errorBox.textContent;
  const result = { id: docId, code: code.value, theme: $('theme').value, error };
  if (image && current && !error) {
    try { result.png = toBase64(new Uint8Array(await (await pngBlob(1568)).arrayBuffer())); } catch { /* text result still helps */ }
  }
  return result;
}

function setAgent(on) {
  agentOn = on;
  try { on ? localStorage.setItem(AGENT, 'on') : localStorage.removeItem(AGENT); } catch { /* storage blocked */ }
  try { sessionStorage.removeItem(AGENT); } catch { /* storage blocked */ }
  connect();
}
$('agent').onclick = () => $('agent-dialog').showModal();
$('agent-toggle').onclick = () => setAgent(!agentOn);
// With several editors open, the agent draws in the one used last.
addEventListener('focus', () => {
  if (events?.readyState === EventSource.OPEN) post('/active');
  else if (agentOn) connect();
});

async function load() {
  // "&agent" is on links the MCP server opens. It connects this tab only and is not remembered.
  if (/^#agent$|&agent$/.test(location.hash)) {
    try { sessionStorage.setItem(AGENT, 'on'); } catch { /* storage blocked */ }
    agentOn = true;
    history.replaceState(null, '', location.pathname + location.search + location.hash.replace(/^#agent$|&agent$/, ''));
  }
  if (location.hash.length > 1) {
    const hash = location.hash;
    // The link has been opened; drop it so a reload keeps later edits.
    history.replaceState(null, '', location.pathname + location.search);
    try {
      await setState(await decodeState(hash));
      save();
      return;
    } catch { toast('That link has no readable diagram.'); }
  }
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem(STORE)); } catch { /* start fresh */ }
  await setState(typeof saved?.code === 'string' ? saved : { code: EXAMPLES.Flowchart, theme: 'default' });
}
addEventListener('hashchange', () => location.hash.length > 1 && load().then(() => agentOn && !events && connect()));
listRecent();
try { agentOn = (localStorage.getItem(AGENT) ?? sessionStorage.getItem(AGENT)) === 'on'; } catch { /* storage blocked */ }
await load();
connect();
code.focus();
code.select();
