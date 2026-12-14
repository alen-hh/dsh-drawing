/**
 * Build the two lazy editor chunks in the DSH Client loader format.
 *
 * - React and React DOM stay external so both chunks use the page's module table.
 * - Excalidraw fonts, CSS and dynamic imports are inlined. The large Xiaolai
 *   CJK font is replaced by a tiny valid fallback so Chinese text falls back to
 *   the system font without a runtime request.
 * - The generated chunks are checked in; installing the bundle needs no build.
 */

import { build } from 'esbuild'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)))
const EXCALIDRAW_DIST = join(ROOT, 'node_modules', '@excalidraw', 'excalidraw', 'dist', 'prod')
const FONT_ROOT = join(EXCALIDRAW_DIST, 'fonts')
const BUILD_DIR = join(ROOT, '.build')

const FALLBACK_FONT_BASE64 = 'd09GMgABAAAAAAIAAA8AAAAABDwAAAGqAAEAAAAAAAAAAAAAAAAAAAAAAAAAAAAAGyAcMAZgP1NUQVREADQRCApYawE2AiQDCAsGAAQgBYICByAMBxtFAwCGh//f79s+9z5EfGaoJjaKikdCIpHw1VlEFg1PYskS/MlbvMdfwOfrF4ihG2HWpdEsjSzxLAsTyDdgDOqGg2K94Bk8F2isq+5i0pRZlRoqoFQCaCp66SPna7th7apdum9ZuWeb7vp7UMSLuKEe6VKqxcz8TCwzIHoBCV9n2pQ5lcYpU5b//f/oef4XPRAQv9JPlMlCaCjQVkJXaf/6DXsCCh0lpMhxg1hG/ELW36RnIMXcVhbmF8pQrANlpZIPSh8FTGHDFgiJYYF6aK97wg9Qj6J+zvWb1GtWrGpWXd24srKmem2uHNOkpqZx1aI7r+7sGtxi9uXB64qh63YvOvP9zM+6129O/bxX9F865fjfKcfBCYHM4EUrhi5vMep3w5w/w8sVPxfBp8kPFltE6pPuoL4EgidmkS5YZFHqIyCmqXiOTNqrdxBw1cAiWRSNhNbUOmmutc6GKdOFCrWgPj7UCJq6G/P+O+PttttGu+2x0jZ7LLDWenttsdIuA/XRj6VGmmaKOSqN3NzpHSnViLLUnWGNtTZab0OxDJTuGgDLR1E6e7+4CgA='
const FALLBACK_FONT = `data:font/woff2;base64,${FALLBACK_FONT_BASE64}`

function dataUrl(file) {
  return `data:font/woff2;base64,${readFileSync(file).toString('base64')}`
}

/** Inline every Excalidraw font reference while its JS/CSS loads. */
function inlineExcalidrawFonts() {
  return {
    name: 'inline-excalidraw-fonts',
    setup(buildApi) {
      buildApi.onLoad(
        { filter: /@excalidraw[\\/]excalidraw[\\/]dist[\\/]prod[\\/].*\.(?:js|css)$/ },
        (args) => {
          let source = readFileSync(args.path, 'utf8')
          if (args.path.endsWith('.css')) {
            source = source.replace(
              /url\((["']?)(?:\.\/)?fonts\/([^"')]+\.woff2)\1\)/g,
              (_match, _quote, relative) => `url("${dataUrl(join(FONT_ROOT, relative))}")`,
            )
          } else {
            source = source.replace(
              /(["'])(?:\.\/)?fonts\/([^"']+\.woff2)\1/g,
              (_match, _quote, relative) => {
                // Xiaolai is deliberately not shipped (12 MiB of CJK subsets).
                // A tiny valid WOFF2 keeps font loading quiet while the system
                // font covers the missing CJK glyphs.
                if (relative.startsWith('Xiaolai/')) return 'globalThis.__DSH_DRAWING_FALLBACK_FONT__'
                return JSON.stringify(dataUrl(join(FONT_ROOT, relative)))
              },
            )
          }
          return { contents: source, loader: args.path.endsWith('.css') ? 'text' : 'js' }
        },
      )
    },
  }
}

async function bundle({ entry, name, globalName, banner }) {
  const raw = join(BUILD_DIR, `${name}.raw.js`)
  await build({
    entryPoints: [join(ROOT, 'src', entry)],
    outfile: raw,
    bundle: true,
    format: 'iife',
    globalName,
    platform: 'browser',
    target: 'es2022',
    jsx: 'automatic',
    conditions: ['production'],
    minify: true,
    legalComments: 'none',
    logLevel: 'warning',
    define: { 'process.env.NODE_ENV': '"production"' },
    loader: { '.css': 'text' },
    external: ['react', 'react-dom', 'react/jsx-runtime', 'react-dom/client'],
    banner: banner === undefined ? undefined : { js: banner },
    plugins: name === 'excalidraw' ? [inlineExcalidrawFonts()] : [],
  })
  const bundled = readFileSync(raw, 'utf8')
  if (name === 'excalidraw' && bundled.includes('./fonts/')) {
    throw new Error('build: an Excalidraw font still points at its package path')
  }
  const chunk = name === 'drawio' ? 'client.drawio.js' : 'client.excalidraw.js'
  const wrapped = `window.__ModuleLoader__.load({\n  id: 'dsh-drawing',\n  chunk: '${chunk}',\n  factory(require) {\n${bundled}\n    return ${globalName};\n  },\n});\n`
  writeFileSync(join(ROOT, name === 'drawio' ? 'client.drawio.js' : 'client.excalidraw.js'), wrapped)
  rmSync(raw, { force: true })
  return join(ROOT, name === 'drawio' ? 'client.drawio.js' : 'client.excalidraw.js')
}

if (!existsSync(join(EXCALIDRAW_DIST, 'index.js'))) {
  throw new Error('build: Excalidraw is not installed; run npm install first')
}
mkdirSync(BUILD_DIR, { recursive: true })

const excalidraw = await bundle({
  entry: 'excalidraw-editor.jsx',
  name: 'excalidraw',
  globalName: '__dshDrawingExcalidraw',
  banner: `globalThis.__DSH_DRAWING_FALLBACK_FONT__ = ${JSON.stringify(FALLBACK_FONT)};`,
})
const drawio = await bundle({
  entry: 'drawio-editor.jsx',
  name: 'drawio',
  globalName: '__dshDrawingDrawio',
})

for (const file of [excalidraw, drawio]) {
  console.log(`${file.slice(ROOT.length + 1)}: ${(statSync(file).size / 1024 / 1024).toFixed(2)} MiB`)
}

// DSH revision-checks the package's main client bundle. A chunk-only rebuild
// must still change that artifact, or an open page can keep the old chunk at
// the old ?rev= URL. Keep a short content hash in a trailing comment.
const chunkHash = createHash('sha256')
  .update(readFileSync(drawio))
  .update(readFileSync(excalidraw))
  .digest('hex')
  .slice(0, 12)
const clientPath = join(ROOT, 'client.js')
const currentClient = readFileSync(clientPath, 'utf8')
const withoutMarker = currentClient.replace(/\n?\/\/ dsh-drawing editor chunks: [0-9a-f]{12}\n?$/, '')
const withMarker = `${withoutMarker.endsWith('\n') ? withoutMarker : `${withoutMarker}\n`}// dsh-drawing editor chunks: ${chunkHash}\n`
if (withMarker !== currentClient) writeFileSync(clientPath, withMarker)
console.log(`editor chunk revision: ${chunkHash}`)
rmSync(BUILD_DIR, { recursive: true, force: true })
