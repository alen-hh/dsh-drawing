# Third-party notices

dsh-drawing bundles the following third-party software. The original plugin
code is independent of these projects; "draw.io" is a registered trademark of
draw.io Ltd, and this plugin is not affiliated with or endorsed by draw.io Ltd.

## draw.io Web editor 31.4.5

`vendor/drawio/` is a trimmed static copy of the draw.io Web application from
https://github.com/jgraph/drawio, Copyright (c) 2006-2025 JGraph Holdings Ltd
and draw.io AG, licensed under the Apache License, Version 2.0.

It was obtained from the `editor/` directory of
`@guowenzhang/dsh-drawioedit@1.3.1`, which is itself an Apache-2.0 distribution
of a trimmed draw.io static webapp. Its `WEB-INF` server code, cloud storage
integrations, service worker and specialist assets were removed by that
distribution. The included files are unmodified relative to that distribution.
The full license text and additional upstream notices (including the icon and
stencil terms) are in `vendor/drawio/LICENSE` and `vendor/drawio/NOTICE`.
Provenance and checksums are in `vendor/drawio/VERSION`.

## draw.io for React 0.1.0

`client.drawio.js` bundles `@drawio/react` 0.1.0, Copyright draw.io Ltd,
licensed under the Apache License, Version 2.0:
https://github.com/jgraph/drawio-react. React and React DOM are not bundled;
they resolve from the DSH page module table.

The Apache License 2.0 text is included at `vendor/drawio/LICENSE`.

## Excalidraw 0.18.1

`client.excalidraw.js` bundles `@excalidraw/excalidraw` 0.18.1 and the static
fonts shipped with it. Excalidraw is Copyright (c) 2023 Excalidraw and licensed
under the MIT License:

```
MIT License

Copyright (c) 2023 Excalidraw

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

React and React DOM are not bundled; they resolve from the DSH page module
table. The Xiaolai CJK font set is deliberately not included; a tiny WOFF2
fallback is used for CSS font loading and Chinese text falls back to the system
font.

### Fonts bundled with Excalidraw

The chunk includes the Latin subsets of the fonts distributed with Excalidraw:
Excalifont (Copyright (c) 2024 Excalidraw), Virgil, Assistant, Nunito,
Lilita One, Cascadia Code and Liberation Sans. They remain under their own
licenses, and the copyright/license text recorded in each font's name table is
carried with the embedded font data. Comic Shanns is distributed under the MIT
License, Copyright (c) 2018 Shannon Miwa, 2023 Jesus Gonzalez, 2023 Rodrigo
Batista de Moraes, 2024 Fini Jastrow, and 2024 Kyle Beechly. The other families
are distributed by Excalidraw with their upstream font licenses, generally the
SIL Open Font License 1.1
(https://openfontlicense.org/open-font-license-official-text/). The Xiaolai CJK
font set is not distributed here.

### Excalidraw's bundled dependency closure

The Excalidraw chunk also contains code from the dependency closure of
`@excalidraw/excalidraw@0.18.1`, installed at the versions below at build time.
The bundle is tree-shaken, so not every package listed here necessarily appears
in the final chunk, but every bundled package is from this set. License texts
for each package are part of that package's published npm distribution.

The inventory was generated from the installed package manifests.

- @antfu/install-pkg@2.1.0 — MIT
- @babel/runtime@7.29.19 — MIT
- @braintree/sanitize-url@6.0.2 — MIT
- @braintree/sanitize-url@7.1.2 — MIT
- @chevrotain/cst-dts-gen@11.0.3 — Apache-2.0
- @chevrotain/gast@11.0.3 — Apache-2.0
- @chevrotain/regexp-to-ast@11.0.3 — Apache-2.0
- @chevrotain/types@11.0.3 — Apache-2.0
- @chevrotain/types@11.1.2 — Apache-2.0
- @chevrotain/utils@11.0.3 — Apache-2.0
- @excalidraw/excalidraw@0.18.1 — MIT
- @excalidraw/laser-pointer@1.3.1 — MIT
- @excalidraw/markdown-to-text@0.1.2 — MIT
- @excalidraw/mermaid-to-excalidraw@2.2.2 — MIT
- @excalidraw/random-username@1.1.0 — MIT
- @floating-ui/core@1.8.0 — MIT
- @floating-ui/dom@1.8.0 — MIT
- @floating-ui/react-dom@2.1.9 — MIT
- @floating-ui/utils@0.2.12 — MIT
- @iconify/types@2.0.0 — MIT
- @iconify/utils@3.1.8 — MIT
- @mermaid-js/parser@0.6.3 — MIT
- @mermaid-js/parser@1.2.1 — MIT
- @radix-ui/primitive@1.1.1 — MIT
- @radix-ui/primitive@1.0.0 — MIT
- @radix-ui/react-arrow@1.1.2 — MIT
- @radix-ui/react-collection@1.0.1 — MIT
- @radix-ui/react-compose-refs@1.1.1 — MIT
- @radix-ui/react-compose-refs@1.0.0 — MIT
- @radix-ui/react-context@1.1.1 — MIT
- @radix-ui/react-context@1.0.0 — MIT
- @radix-ui/react-direction@1.0.0 — MIT
- @radix-ui/react-dismissable-layer@1.1.5 — MIT
- @radix-ui/react-focus-guards@1.1.1 — MIT
- @radix-ui/react-focus-scope@1.1.2 — MIT
- @radix-ui/react-id@1.1.0 — MIT
- @radix-ui/react-id@1.0.0 — MIT
- @radix-ui/react-popover@1.1.6 — MIT
- @radix-ui/react-popper@1.2.2 — MIT
- @radix-ui/react-portal@1.1.4 — MIT
- @radix-ui/react-presence@1.1.2 — MIT
- @radix-ui/react-presence@1.0.0 — MIT
- @radix-ui/react-primitive@2.0.2 — MIT
- @radix-ui/react-primitive@1.0.1 — MIT
- @radix-ui/react-roving-focus@1.0.2 — MIT
- @radix-ui/react-slot@1.1.2 — MIT
- @radix-ui/react-slot@1.0.1 — MIT
- @radix-ui/react-tabs@1.0.2 — MIT
- @radix-ui/react-use-callback-ref@1.1.0 — MIT
- @radix-ui/react-use-callback-ref@1.0.0 — MIT
- @radix-ui/react-use-controllable-state@1.1.0 — MIT
- @radix-ui/react-use-controllable-state@1.0.0 — MIT
- @radix-ui/react-use-escape-keydown@1.1.0 — MIT
- @radix-ui/react-use-layout-effect@1.1.0 — MIT
- @radix-ui/react-use-layout-effect@1.0.0 — MIT
- @radix-ui/react-use-rect@1.1.0 — MIT
- @radix-ui/react-use-size@1.1.0 — MIT
- @radix-ui/rect@1.1.0 — MIT
- @types/d3@7.4.3 — MIT
- @types/d3-array@3.2.2 — MIT
- @types/d3-axis@3.0.6 — MIT
- @types/d3-brush@3.0.6 — MIT
- @types/d3-chord@3.0.6 — MIT
- @types/d3-color@3.1.3 — MIT
- @types/d3-contour@3.0.6 — MIT
- @types/d3-delaunay@6.0.4 — MIT
- @types/d3-dispatch@3.0.7 — MIT
- @types/d3-drag@3.0.7 — MIT
- @types/d3-dsv@3.0.7 — MIT
- @types/d3-ease@3.0.2 — MIT
- @types/d3-fetch@3.0.7 — MIT
- @types/d3-force@3.0.10 — MIT
- @types/d3-format@3.0.4 — MIT
- @types/d3-geo@3.1.1 — MIT
- @types/d3-hierarchy@3.1.7 — MIT
- @types/d3-interpolate@3.0.4 — MIT
- @types/d3-path@3.1.1 — MIT
- @types/d3-polygon@3.0.2 — MIT
- @types/d3-quadtree@3.0.6 — MIT
- @types/d3-random@3.0.4 — MIT
- @types/d3-scale@4.0.9 — MIT
- @types/d3-scale-chromatic@3.1.0 — MIT
- @types/d3-selection@3.0.14 — MIT
- @types/d3-shape@3.2.0 — MIT
- @types/d3-time@3.0.4 — MIT
- @types/d3-time-format@4.0.3 — MIT
- @types/d3-timer@3.0.2 — MIT
- @types/d3-transition@3.0.9 — MIT
- @types/d3-zoom@3.0.9 — MIT
- @types/geojson@7946.0.16 — MIT
- @upsetjs/venn.js@2.0.0 — MIT
- anymatch@3.1.3 — ISC
- aria-hidden@1.2.6 — MIT
- binary-extensions@2.3.0 — MIT
- braces@3.0.3 — MIT
- browser-fs-access@0.29.1 — Apache-2.0
- canvas-roundrect-polyfill@0.0.1 — MIT
- chevrotain@11.0.3 — Apache-2.0
- chevrotain-allstar@0.3.1 — MIT
- chokidar@3.6.0 — MIT
- clsx@1.1.1 — MIT
- commander@7.2.0 — MIT
- commander@8.3.0 — MIT
- cose-base@1.0.3 — MIT
- cose-base@2.2.0 — MIT
- crc-32@0.3.0 — Apache-2.0
- cross-env@7.0.3 — MIT
- cross-spawn@7.1.2 — MIT
- cytoscape@3.35.1 — MIT
- cytoscape-cose-bilkent@4.1.0 — MIT
- cytoscape-fcose@2.2.0 — MIT
- d3@7.9.2 — ISC
- d3-array@3.2.5 — ISC
- d3-array@2.12.1 — BSD-3-Clause
- d3-axis@3.0.1 — ISC
- d3-brush@3.0.1 — ISC
- d3-chord@3.0.2 — ISC
- d3-color@3.1.1 — ISC
- d3-contour@4.0.3 — ISC
- d3-delaunay@6.0.6 — ISC
- d3-dispatch@3.0.2 — ISC
- d3-drag@3.0.1 — ISC
- d3-dsv@3.0.2 — ISC
- d3-ease@3.0.2 — BSD-3-Clause
- d3-fetch@3.0.2 — ISC
- d3-force@3.0.1 — ISC
- d3-format@3.1.3 — ISC
- d3-geo@3.1.2 — ISC
- d3-hierarchy@3.1.3 — ISC
- d3-interpolate@3.0.2 — ISC
- d3-path@3.1.1 — ISC
- d3-path@1.0.9 — BSD-3-Clause
- d3-polygon@3.0.2 — ISC
- d3-quadtree@3.0.2 — ISC
- d3-random@3.0.2 — ISC
- d3-sankey@0.12.3 — BSD-3-Clause
- d3-scale@4.0.3 — ISC
- d3-scale-chromatic@3.1.1 — ISC
- d3-selection@3.0.1 — ISC
- d3-shape@3.2.1 — ISC
- d3-shape@1.3.7 — BSD-3-Clause
- d3-time@3.1.1 — ISC
- d3-time-format@4.1.1 — ISC
- d3-timer@3.0.2 — ISC
- d3-transition@3.0.2 — ISC
- d3-zoom@3.0.1 — ISC
- dagre-d3-es@7.0.14 — MIT
- dayjs@1.11.23 — MIT
- delaunator@5.1.0 — ISC
- detect-node-es@1.1.0 — MIT
- dompurify@3.5.1 — (MPL-2.0 OR Apache-2.0)
- es-toolkit@1.54.0 — MIT
- es6-promise-pool@2.5.0 — MIT
- fastdom@1.0.12 — MIT
- fill-range@7.1.1 — MIT
- fractional-indexing@3.2.0 — CC0-1.0
- fuzzy@0.1.3 — MIT
- get-nonce@1.0.1 — MIT
- glob-parent@5.1.2 — ISC
- glur@1.1.2 — MIT
- hachure-fill@0.5.2 — MIT
- iconv-lite@0.6.3 — MIT
- image-blob-reduce@3.0.1 — MIT
- immutable@4.3.9 — MIT
- import-meta-resolve@4.2.0 — MIT
- inherits@2.0.4 — ISC
- internmap@2.0.3 — ISC
- internmap@1.0.1 — ISC
- is-binary-path@2.1.0 — MIT
- is-extglob@2.1.1 — MIT
- is-glob@4.0.3 — MIT
- is-number@7.0.0 — MIT
- isexe@2.0.0 — ISC
- jotai@2.11.0 — MIT
- jotai-scope@0.7.2 — MIT
- katex@0.16.47 — MIT
- khroma@2.1.0 — MIT
- langium@3.3.1 — MIT
- layout-base@1.0.2 — MIT
- layout-base@2.0.1 — MIT
- lodash-es@4.17.21 — MIT
- lodash.debounce@4.0.8 — MIT
- lodash.throttle@4.1.1 — MIT
- marked@16.4.2 — MIT
- mermaid@11.17.2 — MIT
- multimath@2.0.0 — MIT
- nanoid@4.0.2 — MIT
- nanoid@3.3.3 — MIT
- normalize-path@3.0.0 — MIT
- object-assign@4.1.1 — MIT
- open-color@1.9.1 — MIT
- package-manager-detector@1.10.0 — MIT
- pako@2.0.3 — (MIT AND Zlib)
- path-data-parser@0.1.0 — MIT
- path-key@3.1.1 — MIT
- perfect-freehand@1.2.0 — MIT
- pica@7.1.1 — MIT
- picomatch@2.3.2 — MIT
- png-chunk-text@1.0.0 — MIT
- png-chunks-encode@1.0.0 — MIT
- png-chunks-extract@1.0.0 — MIT
- points-on-curve@0.2.0 — MIT
- points-on-curve@1.0.1 — MIT
- points-on-path@0.2.1 — MIT
- pwacompat@2.0.17 — Apache-2.0
- react-remove-scroll@2.7.2 — MIT
- react-remove-scroll-bar@2.3.9 — MIT
- react-style-singleton@2.2.3 — MIT
- readdirp@3.6.0 — MIT
- robust-predicates@3.0.3 — Unlicense
- roughjs@4.6.6 — MIT
- roughjs@4.6.4 — MIT
- rw@1.3.3 — BSD-3-Clause
- safer-buffer@2.1.2 — MIT
- sass@1.51.0 — MIT
- shebang-command@2.0.0 — MIT
- shebang-regex@3.0.0 — MIT
- sliced@1.0.1 — MIT
- source-map-js@1.3.0 — BSD-3-Clause
- strictdom@1.0.1 — MIT
- stylis@4.4.0 — MIT
- tinyexec@1.5.1 — MIT
- to-regex-range@5.0.1 — MIT
- ts-dedent@2.3.0 — MIT
- tslib@2.9.1 — 0BSD
- tunnel-rat@0.1.2 — MIT
- use-callback-ref@1.3.3 — MIT
- use-sidecar@1.1.3 — MIT
- use-sync-external-store@1.7.0 — MIT
- uuid@14.0.3 — MIT
- vscode-jsonrpc@8.2.0 — MIT
- vscode-languageserver@9.0.1 — MIT
- vscode-languageserver-protocol@3.17.5 — MIT
- vscode-languageserver-textdocument@1.0.16 — MIT
- vscode-languageserver-types@3.17.5 — MIT
- vscode-uri@3.0.8 — MIT
- webworkify@1.5.0 — MIT
- which@2.0.2 — ISC
- zustand@4.5.7 — MIT
