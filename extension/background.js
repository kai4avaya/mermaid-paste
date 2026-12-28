const api = globalThis.browser ?? globalThis.chrome;
const EDITOR = 'app/index.html';

// Same "#base64:" link format the editor already reads.
function editorUrl(code) {
  const bytes = new TextEncoder().encode(JSON.stringify({ code }));
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return api.runtime.getURL(EDITOR) + '#base64:' + btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

// Runs in the page. info.selectionText drops line breaks, which Mermaid needs.
function readSelection() {
  const el = document.activeElement;
  if (el && typeof el.value === 'string') {
    try {
      const text = el.value.slice(el.selectionStart, el.selectionEnd);
      if (text) return text;
    } catch { /* not a text field */ }
  }
  return String(getSelection());
}

api.runtime.onInstalled.addListener(() => {
  api.contextMenus.removeAll().then(() =>
    api.contextMenus.create({ id: 'render', title: 'Render as Mermaid diagram', contexts: ['selection'] }));
});

api.action.onClicked.addListener(() => api.tabs.create({ url: api.runtime.getURL(EDITOR) }));

api.contextMenus.onClicked.addListener(async (info, tab) => {
  let text = '';
  try {
    const [hit] = await api.scripting.executeScript({
      target: { tabId: tab.id, frameIds: [info.frameId ?? 0] },
      func: readSelection
    });
    text = hit?.result ?? '';
  } catch { /* pages such as the built-in PDF viewer refuse scripts */ }
  await api.tabs.create({ url: editorUrl(text || info.selectionText || ''), index: tab.index >= 0 ? tab.index + 1 : undefined });
});
