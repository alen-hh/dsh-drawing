/**
 * Host-side checks for the vendored draw.io file server and its origin route.
 * These use real loopback sockets, but never reach the network.
 */

import assert from 'node:assert/strict'
import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'

import { apply, createDrawioServer, DRAWIO_ROUTE } from '../index.js'

test('serves the vendored editor with a local-only CSP and closes cleanly', async () => {
  const server = createDrawioServer()
  try {
    const origin = await server.origin()
    assert.match(origin, /^http:\/\/127\.0\.0\.1:\d+\/$/)

    const home = await fetch(origin)
    assert.equal(home.status, 200)
    assert.match(home.headers.get('content-type'), /^text\/html/)
    assert.match(home.headers.get('content-security-policy'), /default-src 'none'/)
    assert.match(home.headers.get('content-security-policy'), /script-src 'self'/)
    assert.ok((await home.text()).includes('draw.io'))

    const app = await fetch(new URL('js/app.min.js', origin), { method: 'HEAD' })
    assert.equal(app.status, 200)
    assert.match(app.headers.get('content-type'), /^text\/javascript/)
    assert.ok(Number(app.headers.get('content-length')) > 1024)
    assert.equal(await app.text(), '')

    assert.equal((await fetch(origin, { method: 'POST' })).status, 405)
    assert.equal((await fetch(new URL('missing.js', origin))).status, 404)
    assert.equal((await fetch(new URL('js/', origin))).status, 404)
  } finally {
    await server.close()
  }
  await assert.rejects(server.origin(), /closed/)
})

test('refuses a symlink that leads outside the asset root', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'dsh-drawing-host-'))
  const root = join(dir, 'root')
  const secret = join(dir, 'secret.txt')
  try {
    await mkdir(root)
    await writeFile(join(root, 'index.html'), '<!doctype html><title>editor</title>')
    await writeFile(secret, 'do not serve me')
    await symlink(secret, join(root, 'leak.txt'))

    const server = createDrawioServer({ root })
    try {
      const origin = await server.origin()
      assert.equal((await fetch(origin)).status, 200)
      assert.equal((await fetch(new URL('leak.txt', origin))).status, 404)
    } finally {
      await server.close()
    }
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('registers one authenticated exact route returning the local origin', async () => {
  const routes = []
  const cleanups = []
  const effect = (callback) => {
    const dispose = callback()
    if (typeof dispose === 'function') cleanups.push(dispose)
    return () => { if (typeof dispose === 'function') dispose() }
  }
  const webServer = {
    register: (route) => {
      routes.push(route)
      return () => {}
    },
  }
  const scope = { webServer, effect }
  const ctx = {
    effect,
    inject: (deps, callback) => {
      assert.deepEqual(deps, ['webServer'])
      callback(scope)
      return { dispose() {} }
    },
  }

  apply(ctx)
  assert.equal(routes.length, 1)
  assert.equal(routes[0].kind, 'exact')
  assert.equal(routes[0].path, DRAWIO_ROUTE)
  assert.equal(routes[0].auth, undefined, 'the DSH route keeps its default authenticated policy')

  const response = {
    status: 0,
    headers: {},
    body: '',
    ended: false,
    writeHead(status, headers) {
      this.status = status
      Object.assign(this.headers, headers ?? {})
      return this
    },
    end(body) {
      if (body !== undefined) this.body += String(body)
      this.ended = true
      return this
    },
  }
  await routes[0].handler({ method: 'GET' }, response)
  assert.equal(response.status, 200)
  const payload = JSON.parse(response.body)
  assert.equal(payload.ok, true)
  assert.match(payload.baseUrl, /^http:\/\/127\.0\.0\.1:\d+\/$/)
  assert.equal((await fetch(new URL('index.html', payload.baseUrl))).status, 200)

  for (const cleanup of cleanups.reverse()) cleanup()
  await new Promise((resolve) => setTimeout(resolve, 100))
  await assert.rejects(fetch(payload.baseUrl))
})
