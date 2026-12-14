/**
 * dsh-drawing — Host half.
 *
 * The drawing UI lives in the browser. The Host owns one local resource the
 * browser cannot provide itself: a read-only, loopback-only server for the
 * vendored draw.io editor. A small authenticated discovery route tells the
 * Client where that server is; it starts lazily on the first discovery.
 *
 * @module dsh-drawing
 */

import { createServer } from 'node:http'
import { createReadStream } from 'node:fs'
import { realpath, stat } from 'node:fs/promises'
import { extname, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

/** Authenticated route on the DSH web server that returns the editor origin. */
export const DRAWIO_ROUTE = '/dsh-drawing/drawio'

/** The vendored static draw.io editor. Local installs link the package. */
const DRAWIO_ROOT = fileURLToPath(new URL('./vendor/drawio/', import.meta.url))

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.xml': 'text/xml; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.wasm': 'application/wasm',
  '.map': 'application/json; charset=utf-8',
}

/**
 * A policy for the local editor only: everything comes from this loopback
 * origin except inline styles and the image/blob data a diagram can contain.
 */
const EDITOR_CSP = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "media-src 'self' data: blob:",
  "connect-src 'self'",
  "frame-src 'self' data: blob:",
  "worker-src 'self' blob:",
  "base-uri 'none'",
  "form-action 'self'",
].join('; ')

function sendJson(res, status, body) {
  const text = JSON.stringify(body)
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': String(Buffer.byteLength(text)),
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
  })
  res.end(text)
}

/**
 * Resolve a request path to a real file inside the vendored editor.
 * @param root - the real editor directory.
 * @param pathname - the decoded URL pathname.
 * @returns the real file path, or undefined when the path escapes the editor.
 */
async function fileFor(root, pathname) {
  if (pathname.includes('\0') || pathname.includes('\\')) return undefined
  const relative = pathname === '/' || pathname === '' ? 'index.html' : pathname.replace(/^\/+/, '')
  const candidate = resolve(root, relative)
  if (candidate !== root && !candidate.startsWith(root + sep)) return undefined
  try {
    const real = await realpath(candidate)
    if (real !== root && !real.startsWith(root + sep)) return undefined
    const info = await stat(real)
    if (!info.isFile()) return undefined
    return real
  } catch {
    return undefined
  }
}

/**
 * Start the local draw.io file server lazily.
 * @param options - test seam for a custom asset root.
 * @returns the loopback origin, a closer, and the raw handler for tests.
 */
export function createDrawioServer(options = {}) {
  const root = resolve(options.root ?? DRAWIO_ROOT)
  let server
  let starting
  let closed = false

  const handler = async (req, res) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405, { allow: 'GET, HEAD' })
      res.end()
      return
    }
    let pathname
    try {
      pathname = decodeURIComponent(new URL(req.url ?? '/', 'http://localhost').pathname)
    } catch {
      res.writeHead(400).end()
      return
    }
    let realRoot
    try {
      realRoot = await realpath(root)
    } catch {
      res.writeHead(503).end()
      return
    }
    const file = await fileFor(realRoot, pathname)
    if (file === undefined) {
      res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }).end('not found')
      return
    }
    let info
    try {
      info = await stat(file)
    } catch {
      res.writeHead(404).end()
      return
    }
    const headers = {
      'content-type': MIME[extname(file).toLowerCase()] ?? 'application/octet-stream',
      'content-length': String(info.size),
      'cache-control': pathname === '/' || pathname.endsWith('/index.html')
        ? 'no-cache'
        : 'public, max-age=3600',
      'content-security-policy': EDITOR_CSP,
      'referrer-policy': 'no-referrer',
      'x-content-type-options': 'nosniff',
    }
    if (req.method === 'HEAD') {
      res.writeHead(200, headers).end()
      return
    }
    res.writeHead(200, headers)
    const stream = createReadStream(file)
    stream.on('error', () => { res.destroy() })
    stream.pipe(res)
  }

  async function start() {
    if (closed) throw new Error('dsh-drawing: draw.io server is closed')
    if (server !== undefined) return server
    if (starting === undefined) {
      starting = new Promise((resolveStart, reject) => {
        const next = createServer((req, res) => {
          void handler(req, res).catch(() => {
            if (!res.headersSent) res.writeHead(500)
            res.end()
          })
        })
        next.once('error', reject)
        next.listen(0, '127.0.0.1', () => {
          next.removeListener('error', reject)
          next.on('error', () => {})
          server = next
          resolveStart(next)
        })
      }).catch((error) => {
        starting = undefined
        throw error
      })
    }
    return starting
  }

  return {
    async origin() {
      const next = await start()
      const address = next.address()
      if (address === null || typeof address === 'string') throw new Error('dsh-drawing: no draw.io address')
      return `http://127.0.0.1:${address.port}/`
    },
    async close() {
      closed = true
      if (starting !== undefined) {
        try { await starting } catch { /* the failed start leaves nothing to close */ }
      }
      const next = server
      server = undefined
      starting = undefined
      if (next === undefined) return
      next.close()
      next.closeAllConnections?.()
      await new Promise((resolveClose) => {
        if (next.listening) next.once('close', resolveClose)
        else resolveClose()
      })
    },
    handler,
  }
}

/**
 * Host plugin body: expose the draw.io editor origin while the web server runs.
 * The server itself stays lazy, so profiles that never open the tab pay nothing.
 * @param ctx - Host plugin context.
 */
export function apply(ctx) {
  const drawio = createDrawioServer()
  ctx.effect(() => {
    const fiber = ctx.inject(['webServer'], (scope) => {
      scope.effect(() => scope.webServer.register({
        kind: 'exact',
        path: DRAWIO_ROUTE,
        handler: async (req, res) => {
          if (req.method !== 'GET' && req.method !== 'HEAD') {
            res.writeHead(405, { allow: 'GET, HEAD' }).end()
            return
          }
          try {
            const baseUrl = await drawio.origin()
            const body = JSON.stringify({ ok: true, baseUrl })
            res.writeHead(200, {
              'content-type': 'application/json; charset=utf-8',
              'content-length': String(Buffer.byteLength(body)),
              'cache-control': 'no-store',
              'x-content-type-options': 'nosniff',
            })
            res.end(req.method === 'HEAD' ? undefined : body)
          } catch {
            sendJson(res, 503, { ok: false, code: 'drawio-unavailable' })
          }
        },
      }), 'dsh-drawing: drawio origin')
    })
    return () => {
      try { fiber.dispose() } catch { /* already settling */ }
      void drawio.close()
    }
  }, 'dsh-drawing: local draw.io')
}
