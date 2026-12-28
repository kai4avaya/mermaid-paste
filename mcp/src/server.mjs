#!/usr/bin/env node
// MCP server (stdio) plus a loopback bridge to Mermaid Paste editors open in a browser.
// See "Architecture" in the README. Source: mcp/src/server.mjs, bundled to mcp/server.mjs.
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import http from 'node:http';
import { deflateSync } from 'node:zlib';
import { z } from 'zod';

const HOST = '127.0.0.1';
const PORT = 41731; // fixed: the editor's content security policy names it
const SITE = process.env.MERMAID_PASTE_SITE ?? 'https://kai4avaya.github.io/mermaid-paste/';
const AUTO_OPEN = process.env.MERMAID_PASTE_NO_OPEN !== '1';
const THEMES = ['default', 'neutral', 'dark', 'forest', 'base'];
const MAX_BODY = 32 * 1024 * 1024;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const shareLink = (code, theme = 'default') => SITE + '#pako:' + deflateSync(
  JSON.stringify({ code, mermaid: JSON.stringify({ theme }), updateDiagram: true })).toString('base64url');

// ---- Bridge. The first server process owns the port; later ones send it their calls. ----

const editors = new Map(); // client id -> { res, active }
const waiting = new Map(); // request id -> { client, resolve, reject }
let isHub = false;
let hubSince = 0;

const siteOrigin = new URL(SITE).origin;
const allowedOrigin = (o) => o === siteOrigin || /^(chrome|moz)-extension:\/\/[\w-]+$/.test(o ?? '');

async function readJson(req) {
  const chunks = [];
  let size = 0;
  for await (const c of req) {
    if ((size += c.length) > MAX_BODY) throw new Error('Request too large');
    chunks.push(c);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

async function handle(req, res) {
  const url = new URL(req.url, `http://${HOST}:${PORT}`);
  const reply = (status, body = {}) => {
    res.writeHead(status, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(body));
  };
  // Rejecting other Host values stops DNS rebinding.
  if (req.headers.host !== `${HOST}:${PORT}`) return reply(403);

  // Other server processes. Browsers always send Origin on a POST, so web pages cannot get here.
  if (url.pathname === '/agent' && req.method === 'POST') {
    if (req.headers.origin || !req.headers['x-mermaid-paste']) return reply(403);
    const { op, args } = await readJson(req);
    if (!Object.hasOwn(ops, op)) return reply(404);
    try { return reply(200, { result: await ops[op](args) }); }
    catch (e) { return reply(200, { error: e.message }); }
  }

  if (!allowedOrigin(req.headers.origin)) return reply(403);
  res.setHeader('Access-Control-Allow-Origin', req.headers.origin);
  res.setHeader('Vary', 'Origin');
  if (req.method === 'OPTIONS') {
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    return res.writeHead(204).end();
  }
  const id = url.searchParams.get('client');
  if (url.pathname === '/events' && req.method === 'GET' && id) {
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store' });
    res.write(': connected\n\n');
    const editor = { res, active: Date.now() };
    editors.set(id, editor);
    const beat = setInterval(() => res.write(': ping\n\n'), 20000);
    res.on('close', () => {
      clearInterval(beat);
      if (editors.get(id) === editor) editors.delete(id);
      for (const [key, w] of waiting) if (w.editor === editor) { waiting.delete(key); w.reject(new Error('The editor was closed.')); }
    });
    return;
  }
  if (url.pathname === '/active' && req.method === 'POST') {
    if (editors.has(id)) editors.get(id).active = Date.now();
    return reply(200);
  }
  if (url.pathname === '/result' && req.method === 'POST') {
    const body = await readJson(req);
    const w = waiting.get(body.request);
    waiting.delete(body.request);
    w?.resolve(body.result);
    return reply(200);
  }
  reply(404);
}

function listen() {
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => handle(req, res).catch(() => { if (!res.headersSent) res.writeHead(400); res.end(); }));
    server.once('error', (e) => (e.code === 'EADDRINUSE' ? resolve(false) : reject(e)));
    server.listen(PORT, HOST, () => { isHub = true; hubSince = Date.now(); resolve(true); });
  });
}

// Take over the port when the process that had it exits, so open editors can reconnect.
async function keepBridge() {
  while (!isHub) {
    if (await listen().catch(() => false)) return;
    await sleep(2000);
  }
}

async function call(op, args) {
  if (isHub) return ops[op](args);
  let res, body;
  try {
    res = await fetch(`http://${HOST}:${PORT}/agent`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Mermaid-Paste': '1' }, body: JSON.stringify({ op, args })
    });
    body = await res.json();
  } catch {
    if (isHub || await listen().catch(() => false)) return ops[op](args);
    throw new Error(`Port ${PORT} is in use by another program, so the editor cannot be reached.`);
  }
  if (!res.ok) throw new Error(`Port ${PORT} is in use by another program, so the editor cannot be reached.`);
  if (body.error) throw new Error(body.error);
  return body.result;
}

const activeEditor = () => [...editors.values()].sort((a, b) => b.active - a.active)[0];

async function waitForEditor(ms) {
  for (const end = Date.now() + ms; Date.now() < end; await sleep(100)) if (editors.size) return true;
  return editors.size > 0;
}

function ask(op, args) {
  const editor = activeEditor();
  const request = randomUUID();
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => { waiting.delete(request); reject(new Error('The editor did not answer within 30 seconds.')); }, 30000);
    const done = (fn) => (v) => { clearTimeout(timer); fn(v); };
    waiting.set(request, { editor, resolve: done(resolve), reject: done(reject) });
    editor.res.write(`data: ${JSON.stringify({ request, op, ...args })}\n\n`);
  });
}

function openBrowser(url) {
  const [cmd, args] = process.platform === 'darwin' ? ['open', [url]]
    : process.platform === 'win32' ? ['rundll32', ['url.dll,FileProtocolHandler', url]]
    : ['xdg-open', [url]];
  spawn(cmd, args, { stdio: 'ignore', detached: true }).on('error', () => {}).unref();
}

const ops = {
  async render(args) {
    // Editors retry every few seconds, so give an open one a moment after startup.
    await waitForEditor(hubSince + 4000 - Date.now());
    let opened = false;
    if (!editors.size && AUTO_OPEN) {
      // The diagram travels in the link, so it shows even if the user declines the connection.
      const link = shareLink(args.code, args.theme);
      openBrowser(link.length < 30000 ? link + '&agent' : SITE + '#agent');
      opened = true;
      await waitForEditor(20000);
    }
    if (!editors.size) return { connected: false, opened };
    return { connected: true, ...(await ask('render', args)) };
  },
  async get(args) {
    await waitForEditor(hubSince + 4000 - Date.now());
    if (!editors.size) return { connected: false };
    return { connected: true, ...(await ask('get', args)) };
  }
};

// ---- MCP tools ----

const NOT_CONNECTED = 'No editor is connected. Ask the user to open Mermaid Paste (the site or the extension), click Agent and choose Turn on.';
const content = (text, png) => [{ type: 'text', text }, ...(png ? [{ type: 'image', data: png, mimeType: 'image/png' }] : [])];
const tool = (fn) => async (args) => {
  try { return await fn(args); }
  catch (e) { return { isError: true, content: content(e.message) }; }
};

const server = new McpServer({ name: 'mermaid-paste', version: __VERSION__ });

server.registerTool('render_diagram', {
  title: 'Render diagram',
  description: 'Render Mermaid code live in the user\'s open Mermaid Paste editor, opening a browser tab if none is connected. '
    + 'Returns a diagram_id, a share link and any syntax error. To revise a diagram, pass its diagram_id; '
    + 'call get_diagram first, because the user may have edited it.',
  inputSchema: {
    code: z.string().min(1).describe('Complete Mermaid source'),
    theme: z.enum(THEMES).optional().describe('Leave out to keep the user\'s theme'),
    diagram_id: z.string().optional().describe('Update this diagram in place. Leave out to start a new one.'),
    include_image: z.boolean().optional().describe('Also return a PNG, to check the layout')
  },
  annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false }
}, tool(async ({ code, theme, diagram_id, include_image }) => {
  const id = diagram_id ?? randomUUID();
  const r = await call('render', { id, code, theme, image: !!include_image });
  const link = shareLink(code, theme ?? r.theme);
  if (!r.connected) {
    return { content: content(`${r.opened ? 'Opened a browser tab with the diagram, but it did not connect, so whether it rendered is unknown. The user may need to allow the browser\'s local network prompt.' : NOT_CONNECTED}\nLink: ${link}`) };
  }
  if (r.error) return { isError: true, content: content(`Mermaid could not render this:\n${r.error}\ndiagram_id: ${id}`) };
  return { content: content(`Rendered in the user's browser.\ndiagram_id: ${id}\nLink: ${link}`, r.png) };
}));

server.registerTool('get_diagram', {
  title: 'Get current diagram',
  description: 'Read the diagram now open in the user\'s Mermaid Paste editor, including edits the user made by hand.',
  inputSchema: { include_image: z.boolean().optional().describe('Also return a PNG') },
  annotations: { readOnlyHint: true, openWorldHint: false }
}, tool(async ({ include_image }) => {
  const r = await call('get', { image: !!include_image });
  if (!r.connected) return { isError: true, content: content(NOT_CONNECTED) };
  return { content: content(JSON.stringify({ diagram_id: r.id, theme: r.theme, error: r.error, code: r.code }, null, 2), r.png) };
}));

keepBridge();
process.stdin.on('end', () => process.exit(0));
process.stdin.on('close', () => process.exit(0));
await server.connect(new StdioServerTransport());
