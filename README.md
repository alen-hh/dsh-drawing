[English](README.md) | [简体中文](README.zh.md)

[![npm version](https://img.shields.io/npm/v/dsh-drawing)](https://www.npmjs.com/package/dsh-drawing)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

# dsh-drawing: Excalidraw · draw.io

Type `/draw` in the conversation composer, or choose **Drawing** from the "Commands" section of the `/` menu (like the "Ask" (`询问 ask`) row, this row shows the gray `draw` alias after its name), to **open the drawing panel in the right sidebar** while the chat on the left remains usable. The panel has two tabs: **Excalidraw (first and default) and draw.io**. Both run locally without an online drawing service, and each one can export the current canvas as a PNG with **Add to message** in the lower-right corner. **The panel stays open, and the image is not sent automatically.** It is only a draft attachment and is not written to the session log or turned into a model message.

The original free-drawing mode is no longer in the tab bar; its old data remains on this machine and is described under "Attachments and local storage".

The panel is a page in the host's right sidebar, not a modal: it can coexist with files, terminals, browser pages, and so on; it can be split, dragged into a floating panel, or temporarily shown fullscreen with the display toggle in the panel's top-right corner.

## Entry points

| Method | Behavior |
| --- | --- |
| Type `/draw` and press Enter | Open the canvas in the right sidebar (focus it if already open), starting on Excalidraw |
| `/` menu → Commands → **Drawing draw** | Same as above |
| **+** at the top of the right sidebar → guide → **Drawing** card | Same as above; switches that slot directly to the canvas page |

The command name is `draw`; the display name is **Drawing** (`绘画` in Chinese); the gray English alias is rendered automatically by the host's command menu. It also works in a new session before the first message is sent; all it needs is a composer. The command is client-owned and does not go through the Host command directory.

## Two modes

The tabs are always ordered **Excalidraw, draw.io**:

| Tab | Editor | Data and delivery |
| --- | --- | --- |
| Excalidraw | the official Excalidraw React component bundled with this plugin | First and default; loaded when the canvas page opens; no CDN, fonts and styles are local |
| draw.io | the draw.io Web editor bundled with this plugin | Only files from a loopback address served by the Host; no diagrams.net, no account |

- Every newly opened canvas starts on Excalidraw; closing and reopening does the same. The last tab is not remembered.
- Switching tabs does not unmount an editor: Excalidraw's selection/zoom/undo and the draw.io editor state are kept. Running `/draw` while the page is already open only focuses it and does not change the current tab.
- A mode that has been visited is kept in memory while hidden and out of the keyboard focus order; everything is released when the canvas page closes.
- Clicking a tab with the mouse moves focus to its editor; switching with the arrow keys keeps focus in the tab strip.

### Excalidraw

The official Excalidraw component is shipped as a lazy chunk. Because it is the default tab, this chunk is fetched and initialised whenever the canvas page opens; starting the plugin itself does not load the full editor. Styles and the editor's Latin fonts are inlined in the chunk; languages and dependencies are pre-bundled and no CDN is contacted.

- It brings Excalidraw's core whiteboard tools: shapes, arrows, freehand drawing, text, images, undo/redo, zoom and more. The editor uses a light appearance and follows the DSH language (`zh-CN` / `en`).
- A small set of scene preferences (white background, grid) is saved with the scene; selection, zoom, theme and other transient state are not. Closing the whole page and reopening restores the scene but not the undo stack. Switching tabs inside the page keeps everything.
- **Add to message** exports a white-background PNG without selection chrome or the UI.
- A load failure shows an error and **Retry**. Render errors are contained inside the Excalidraw tab instead of blanking the whole right sidebar.
- To keep the package smaller, the Xiaolai CJK font set is not bundled. Chinese text falls back to the system font and still renders and exports. Latin fonts are inlined.

### draw.io

draw.io uses a trimmed copy of the official Web app bundled in `vendor/drawio` and pinned to version 31.4.5. The Host half starts a loopback-only static server the first time the draw.io tab is opened and closes it when the plugin unloads. The iframe on that random local port talks to the canvas only through draw.io's embed protocol. It has a different origin from the DSH page and cannot read DSH's DOM or APIs.

- The editor files come from this machine; it does not load online shape libraries, cloud storage, the plugin marketplace, or third-party scripts. The diagram XML stays in this browser.
- Multiple pages are supported; the whole XML is saved. The editor's Save / Save and Exit / Exit buttons are hidden because the Host handles persistence.
- **Add to message** exports the current page as a white-background PNG without editor chrome or the grid. It is disabled for an empty diagram.
- If the local server fails or loading times out, the tab shows an error with **Retry**; retrying recreates the iframe with the latest local XML. A failure never overwrites saved content.
- The local draw.io server can only be reached from the machine running the DSH Host, so this tab is available only in DSH Desktop or on a local `localhost` / `127.0.0.1` page. When DSH is opened through another address, the tab reports that it is unavailable; Excalidraw still works.

## Attachments and local storage

- In both modes, **Add to message** creates a PNG and adds it through the current session's draft-attachment API. **The panel does not close.** If the composer is busy, nothing is added and a retry message appears. Images are never sent automatically.
- File names include the mode: `dsh-drawio-*.png` or `dsh-excalidraw-*.png`.
- Both editors first export at 2× and downscale if the PNG exceeds 8 MiB or its longest edge exceeds 4096 px. If it is still too large, an error is shown instead of adding an oversized image.
- draw.io XML and Excalidraw JSON (including embedded image files) live in the browser's IndexedDB database `dsh-drawing`, store `documents`, keyed by `[sessionId, mode]`. They are independent of each other. Writes are debounced and serialised, then flushed on tab switch, page hide and close.
- A damaged draw.io or Excalidraw document is not silently replaced with an empty one: the UI reports that the local document could not be read and keeps the original record. If IndexedDB is unavailable or full, editing continues in memory, the footer keeps warning that local saving failed, and **Add to message** still works.
- The right sidebar layout itself is saved per session (host behavior). The inner tab still starts on Excalidraw; both modes' content is restored from local storage.
- The old free-drawing mode is no longer in the tab bar; its former `localStorage` record at `dsh-drawing:v1:<sessionId>` is not read, overwritten or deleted.
- Content stays in the local browser unless you add it as a message attachment and send it. The draw.io editor files also come only from the loopback server on this machine, not from diagrams.net. If the Host's upload limit rejects an attachment, the attachment bar shows the failure (existing host behavior) and the canvas content remains.
- Deleting a session or uninstalling the plugin does not clean up browser drawing data.

## Limitations

- The local stores for both editors are tied to this browser origin; another browser or profile does not receive them.
- The local draw.io server needs the browser and the DSH Host on the same machine, so the draw.io tab is unavailable in remote DSH sessions; Excalidraw still works.
- The bundled draw.io static editor is trimmed: no online shape libraries, cloud drive integrations, plugins, service worker or server-side export. Upgrades require replacing `vendor/drawio` and updating its version manifest. It is pinned to 31.4.5.
- The Excalidraw CJK font set (Xiaolai) is not bundled; Chinese uses the system font. Opening the canvas page loads about 8.6 MiB of Excalidraw chunk from the local plugin directory.
- draw.io and Excalidraw keep their own light, white-surface editor appearance and do not follow a dark DSH theme; the tab bar, footer and buttons still use host theme tokens.
- Neither mode enters the session log or takes part in fork/resume, and neither creates a model message. Excalidraw does not restore its undo stack after the page is closed.
- The sidebar tab title is captured when opened; it keeps that language after a UI language switch. Without a right-sidebar service the plugin registers nothing at all.
- The local draw.io service and Host route need DSH's Web service. Without it only the draw.io tab fails; Excalidraw still works.

## Development and testing

```sh
cd dsh-drawing
npm install
npm run build          # rebuild both lazy editor chunks and refresh the cache marker
npm test               # Node tests, including the Host file server and manifest checks
node --check index.js
node --check client.js
```

Source layout:

- `index.js`: Host half — the loopback draw.io server and the `/dsh-drawing/drawio` origin-discovery route on the DSH WebServer.
- `client.js`: tab shell, shared attachment and storage logic, draw.io/Excalidraw panels. The editors themselves live under `src/` and are bundled by `scripts/build-editors.mjs`.
- `client.drawio.js`, `client.excalidraw.js`: checked-in generated chunks; installing or enabling the plugin does not need a build.
- `vendor/drawio/`: trimmed upstream draw.io 31.4.5 static site. Provenance, version and checksums are in its `VERSION` and `NOTICE`.
- `THIRD_PARTY_NOTICES.md`: licenses and the dependency inventory for draw.io, `@drawio/react`, Excalidraw and the bundled fonts/libraries.

After editing `client.js` or `src/`, run `npm run build`; if a page still runs old code, refresh it or restart the Desktop app.

## Install

The plugin is published as [`dsh-drawing` on npm](https://www.npmjs.com/package/dsh-drawing) and hosted at [`alen-hh/dsh-drawing` on GitHub](https://github.com/alen-hh/dsh-drawing).

`dsh-drawing` is a DSH bundle, not a library for `npm install` in an ordinary project. Install it into a DSH profile with the DSH CLI or the plugin manager.

### npm (recommended)

```sh
npx @deepseek-ai/dsh plugin --profile web add dsh-drawing
```

If `dsh` is already on your `PATH`, the same command is `dsh plugin --profile web add dsh-drawing`. Replace `web` with the profile you want to install into (for the Desktop app, use your Desktop profile's name). The npm package ships prebuilt editor chunks, so no build step is needed.

### GitHub

```sh
npx @deepseek-ai/dsh plugin --profile web add github:alen-hh/dsh-drawing
```

### Local checkout

```sh
npx @deepseek-ai/dsh plugin --profile web add /path/to/dsh-drawing
```

You can also use **Settings → Plugins → Add plugin** in DSH and choose the local directory.

After installing, open the canvas with `/draw` or the **Drawing** guide card in the right sidebar. A new or upgraded Host plugin may need a page refresh or a DSH restart before the new code is visible.

## License

The plugin's original code is licensed under the [MIT License](LICENSE). Bundled third-party components keep their own licenses: draw.io is Apache-2.0, Excalidraw is MIT, and their fonts and dependencies have separate notices. See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) and `vendor/drawio/NOTICE`. "draw.io" is a registered trademark; this plugin is not affiliated with draw.io Ltd.
