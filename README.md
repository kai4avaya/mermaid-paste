# Mermaid Paste

Paste a [Mermaid](https://mermaid.js.org) diagram and see it rendered. Use it at
**https://kai4avaya.github.io/mermaid-paste/** or as a Firefox or Chrome extension that works offline.
AI agents can draw in the open editor through MCP.

- Live preview with pan, zoom and themes
- Save as PNG or SVG
- Reopens your last diagram, and keeps the 30 most recent ones in your browser
- Share links that hold the whole diagram, in the same format as mermaid.live
- In the extensions: select Mermaid code on any page, right-click, **Render as Mermaid diagram**
- Accepts Markdown with a ` ```mermaid ` block, and pasted mermaid.live links
- MCP server, so an agent can render a diagram in your browser, see errors, and read your edits

## Connect an MCP agent

You need Node.js 20 or later. The server is one bundled file, so there is nothing to install.

1. Get the code:

   ```sh
   git clone https://github.com/kai4avaya/mermaid-paste.git
   ```

2. Add the server to your agent. For Claude Code:

   ```sh
   claude mcp add --scope user mermaid-paste -- node /full/path/to/mermaid-paste/mcp/server.mjs
   ```

   For other MCP clients that run local servers:

   ```json
   {
     "mcpServers": {
       "mermaid-paste": { "command": "node", "args": ["/full/path/to/mermaid-paste/mcp/server.mjs"] }
     }
   }
   ```

3. Open the site or the extension, click **Agent**, and choose **Turn on**. If the browser asks about
   access to this device or local network, allow it.
4. Ask your agent to draw something.

If no editor is connected, the agent opens the site in a new tab with the diagram in the link. It cannot
open the extension by itself, so open that first if you prefer it.

### Tools

| Tool | What it does |
|---|---|
| `render_diagram` | Renders `code` in the editor. Returns a `diagram_id`, a share link and any syntax error. Pass `diagram_id` to update the same diagram. Optional: `theme`, `include_image`. |
| `get_diagram` | Returns the open diagram with your edits, its `diagram_id`, theme and any error. Optional: `include_image`. |

### Settings

| Environment variable | Effect |
|---|---|
| `MERMAID_PASTE_NO_OPEN=1` | Never open a browser tab |
| `MERMAID_PASTE_SITE` | Use your own copy of the site, for a fork. Full address, ending in `/` |

### Limits

- The agent and the browser must be on the same computer. An agent running in the cloud cannot reach your browser.
- [WebMCP](https://webmachinelearning.github.io/webmcp/), where a page offers tools straight to the
  browser's own agent, is not supported yet. The draft API is still changing.

## Architecture

There is one app, in `docs/`. GitHub Pages serves it, and the build copies the same files into both
extensions. No server stores or renders diagrams.

```mermaid
flowchart LR
    subgraph computer[Your computer]
        A[MCP agent] <-->|stdio| S["MCP server<br>mcp/server.mjs"]
        S <-->|"127.0.0.1:41731"| E
        subgraph browser[Browser]
            P["Any web page"] -->|right-click selection| X["Extension<br>background.js"]
            X -->|opens with code| E["Editor<br>docs/app.js"]
            E --> M["Mermaid<br>bundled"]
            E <--> L[(localStorage)]
        end
    end
    G[GitHub Pages] -->|serves the site version| E
```

### Parts

| Path | Role |
|---|---|
| `docs/` | The editor: `index.html`, `app.js`, `style.css`, and a bundled copy of Mermaid in `vendor/` |
| `extension/background.js` | Toolbar button and right-click menu. Opens the editor with the selected code in the URL hash |
| `extension/manifest.json` | Manifest fields shared by both browsers. The build adds the browser-specific ones |
| `mcp/src/server.mjs` | MCP server and browser bridge. The build bundles it to `mcp/server.mjs`, which is committed |
| `scripts/build.mjs` | Updates Mermaid, bundles the MCP server, and builds and zips both extensions |
| `store/` | Text and screenshot for the extension stores |

### How an agent's diagram reaches the browser

```mermaid
sequenceDiagram
    participant A as Agent
    participant S as MCP server
    participant E as Editor
    E->>S: GET /events (stays open)
    A->>S: render_diagram(code)
    S-->>E: event: render
    E->>E: Render, save to Recent
    E->>S: POST /result (error, optional PNG)
    S->>A: diagram_id, link, any error
```

- **Editor to server:** the editor holds a server-sent events stream open and posts results back. It retries
  every 3 seconds, so either side can start first.
- **Several editors open:** the agent draws in the one you used last.
- **Several agents running:** each starts its own server process. The first one owns the port and the others
  pass their calls to it. If it exits, another takes over.
- **No editor open:** the server opens the site with `#pako:<diagram>&agent`. The diagram shows straight from
  the link, and `&agent` connects that tab only.

### Links and storage

- Share links are `#pako:` followed by base64url of deflated JSON. Browsers do not send the part after `#` to the web server.
- `localStorage` holds the open diagram, the recent list and the Agent setting. The site and each extension have separate storage.

### Security

- The bridge listens on `127.0.0.1` only. It checks the `Host` header, and accepts browser requests only from the
  site and from browser extensions.
- The Agent connection is off by default. While it is on, connected agents can read the open diagram and replace it.
  Replaced diagrams stay under **Recent**.
- Other programs and other user accounts on the same computer can reach the bridge while it runs, and so can other
  extensions you have installed. There is no password on it.
- Diagram code is untrusted, so Mermaid runs with `securityLevel: 'strict'`, and the page's content security
  policy blocks inline scripts and any network connection except the bridge. Images a diagram links to over https do load.

## Build

```sh
npm ci
npm run build   # writes mcp/server.mjs, dist/firefox, dist/chrome and a zip of each
npm run lint    # Mozilla's extension checker
```

## Install a local build

- **Chrome:** open `chrome://extensions`, turn on Developer mode, choose **Load unpacked**, pick `dist/chrome`.
- **Firefox:** open `about:debugging#/runtime/this-firefox`, choose **Load Temporary Add-on**, pick
  `dist/firefox/manifest.json`. Firefox removes it on restart; a permanent install needs a signed build.

See [store/LISTING.md](store/LISTING.md) for publishing.

MIT licensed. Bundled packages keep their own licenses. Not affiliated with the Mermaid project.
