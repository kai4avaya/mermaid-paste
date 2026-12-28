# Store submission

Run `npm ci && npm run build` first. Upload the zips from `dist/`.
For every later upload, raise `version` in `package.json` and rebuild.

## Listing text

**Name:** Mermaid Paste

**Summary:** Paste a Mermaid diagram and see it rendered. Works offline.

**Description:**

Paste Mermaid code and see the diagram as you type.

- Click the toolbar button to open the editor.
- Select Mermaid code on any page, right-click, and choose "Render as Mermaid diagram".
- Pan, zoom and switch themes.
- Save as PNG or SVG.
- Pick up where you left off: your last diagram reopens, and recent ones are one click away.
- Let an AI agent on your computer draw in the editor through MCP (optional, off by default).
- Copy a link that opens the diagram in any browser. The diagram is stored in the link itself.

Rendering happens in your browser. There is no account and no tracking.

This is an independent project and is not affiliated with the Mermaid project.

**Category:** Developer Tools (Chrome), Web Development (Firefox)
**Privacy policy:** https://kai4avaya.github.io/mermaid-paste/privacy.html
**Homepage:** https://github.com/kai4avaya/mermaid-paste

## Firefox: https://addons.mozilla.org/developers/

1. Sign in and choose **Submit a New Add-on**.
2. Pick **On this site** for a public listing, or **On your own** for a signed file you install yourself.
3. Upload `dist/mermaid-paste-firefox-<version>.zip`.
4. Asked whether you use minified code, answer **yes** and provide the source: this repository, without `node_modules` and `dist`.
5. Reviewer note: "`app/vendor/mermaid.min.js` is the unmodified file from the `mermaid` npm package, at the version in package-lock.json. Build with `npm ci && npm run build`. The `innerHTML` assignment in `app/app.js` inserts Mermaid's output, produced with securityLevel 'strict'. The optional Agent feature connects to http://127.0.0.1:41731, a local MCP server the user installs (source in `mcp/`). It is off until the user turns it on."
6. Data collection: the manifest declares `none`, because the developer receives nothing. The Agent feature does pass diagrams to a program on the user's computer, so check that answer against Mozilla's current definition before you submit.

## Chrome: https://chrome.google.com/webstore/devconsole

1. Register as a developer (one-time $5 fee, and 2-Step Verification on the Google account).
2. Choose **New item** and upload `dist/mermaid-paste-chrome-<version>.zip`.
3. Add the listing text and the screenshot from `store/`.
4. Fill in the privacy tab:
   - **Single purpose:** Render Mermaid diagram code that the user pastes or selects.
   - **contextMenus:** Adds "Render as Mermaid diagram" to the right-click menu for selected text.
   - **activeTab:** Reads the selected text in the current tab, only after the user picks that menu item.
   - **scripting:** Runs one function that returns the selected text with its line breaks, which the menu event removes.
   - **Remote code:** No. All code is in the package.
   - **Data usage:** The developer collects none. If asked about local connections: the optional Agent feature, off by default, exchanges diagrams with a local MCP server at 127.0.0.1.
