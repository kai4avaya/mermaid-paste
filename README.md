# Mermaid Paste

Paste a [Mermaid](https://mermaid.js.org) diagram and see it rendered. Use it at
**https://kai4avaya.github.io/mermaid-paste/** or as a Firefox or Chrome extension that works offline.

- Live preview with pan, zoom and themes
- Save as PNG or SVG
- Reopens your last diagram, and keeps the 30 most recent ones in your browser
- Share links that hold the whole diagram, in the same format as mermaid.live
- Select Mermaid code on any page, right-click, **Render as Mermaid diagram**
- Accepts Markdown with a ` ```mermaid ` block, and pasted mermaid.live links

## Build

```sh
npm ci
npm run build   # writes dist/firefox, dist/chrome and a zip of each
```

## Install a local build

- **Chrome:** open `chrome://extensions`, turn on Developer mode, choose **Load unpacked**, pick `dist/chrome`.
- **Firefox:** open `about:debugging#/runtime/this-firefox`, choose **Load Temporary Add-on**, pick
  `dist/firefox/manifest.json`. Firefox removes it on restart; a permanent install needs a signed build.

See [store/LISTING.md](store/LISTING.md) for publishing.

## Layout

- `docs/` is the app, served by GitHub Pages and copied into both extensions
- `extension/` has the background script and base manifest
- `scripts/build.mjs` updates the bundled Mermaid and builds both packages

MIT licensed. Mermaid is bundled under its own MIT license. Not affiliated with the Mermaid project.
