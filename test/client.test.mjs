/**
 * Pure-function and registration checks for the dsh-drawing client bundle.
 *
 * The bundle is a classic script that registers a factory on the page's module
 * loader; this test evaluates it with a stub `window`, a minimal `document`
 * (rule: the apply effect injects the stylesheet), and a fake React. Nothing
 * here mounts the right-Sidebar page or touches a real DOM.
 */

import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'

/** React surface the bundle destructures at module scope. */
const fakeReact = {
  createElement: () => null,
  Component: class Component {
    constructor(props) {
      this.props = props
    }
  },
  useEffect: () => undefined,
  useRef: () => ({ current: undefined }),
  useState: (initial) => [typeof initial === 'function' ? initial() : initial, () => undefined],
}

/** A store for the mutable active locale used by command `available` checks. */
const localeState = { active: 'zh' }

/** Recorded registrations and contributions for one plugin instance. */
function makeHarness({ sidebar = true } = {}) {
  const contributions = []
  const registrations = []
  const locales = []
  const effects = []
  const tabTypes = []
  const opened = []
  const ctx = {
    locale: {
      bind: () => (key) => key,
      register: (ns, dicts) => { locales.push({ ns, dicts }); return () => {} },
      getLocale: () => ({ active: localeState.active, locales: [], revision: 0 }),
      subscribe: () => () => {},
    },
    slots: {
      inject: (key, callback) => callback(),
      register: (options, component) => {
        registrations.push({ options, component })
        return () => {}
      },
    },
    commandUi: {
      register: (contribution) => {
        contributions.push(contribution)
        return () => {}
      },
    },
    sessions: {},
    effect: (callback) => {
      const dispose = callback()
      effects.push(dispose)
      return () => { if (typeof dispose === 'function') dispose() }
    },
    get: () => undefined,
    on: () => () => {},
    // The plugin registers everything inside one optional sub-fiber; without
    // the right Sidebar the callback must never run.
    inject: (deps, callback) => {
      const names = Array.isArray(deps) ? deps : [deps]
      if (!sidebar) return () => {}
      const sub = {
        ...ctx,
        sidebarRight: { openTab: (kind) => { opened.push(kind) } },
        sidebarRightTabs: { register: (definition) => { tabTypes.push(definition); return () => {} } },
      }
      callback(sub)
      return () => {}
    },
  }
  return { ctx, contributions, registrations, locales, effects, tabTypes, opened }
}

/** Evaluate the bundle and return its factory. */
async function loadFactory() {
  const source = await readFile(new URL('../client.js', import.meta.url), 'utf8')
  let entry
  const window = { __ModuleLoader__: { load: (loaded) => { entry = loaded } } }
  // eslint-disable-next-line no-new-func
  new Function('window', source)(window)
  assert.equal(entry.id, 'dsh-drawing', 'bundle registers the package id')
  assert.equal(typeof entry.factory, 'function')
  return entry.factory
}

/** Install the minimal document used by the stylesheet effect. */
function installDocument() {
  const created = []
  globalThis.document = {
    createElement: (tag) => {
      const element = {
        tagName: String(tag).toUpperCase(),
        textContent: '',
        attributes: {},
        setAttribute(name, value) { this.attributes[name] = String(value) },
        remove() { this.removed = true },
      }
      created.push(element)
      return element
    },
    head: { appendChild: () => {} },
  }
  return created
}

/** Create one plugin instance with the test seam enabled. */
async function loadPlugin() {
  const factory = await loadFactory()
  globalThis.__DSH_DRAWING_TEST__ = true
  try {
    return factory((name) => {
      if (name === 'react') return fakeReact
      throw new Error(`unexpected module request: ${name}`)
    })
  } finally {
    delete globalThis.__DSH_DRAWING_TEST__
  }
}

test('cycles presets and clamps drags inside the paper', async () => {
  const plugin = await loadPlugin()
  const { cycleValue, clampTranslation } = plugin.__test__

  assert.equal(cycleValue([2, 4, 8], 2, 1), 4)
  assert.equal(cycleValue([2, 4, 8], 8, 1), 2)
  assert.equal(cycleValue([2, 4, 8], 2, -1), 8)
  assert.equal(cycleValue([16, 22, 30, 40], 30, -1), 22)

  const rect = { id: 'r', kind: 'rect', x: 100, y: 200, w: 300, h: 200, stroke: '#000', fill: 'none', strokeWidth: 2 }
  assert.deepEqual(clampTranslation(rect, -1000, -1000), { dx: -100, dy: -200 })
  assert.deepEqual(clampTranslation(rect, 5000, 5000), { dx: 1200, dy: 600 })
  assert.deepEqual(clampTranslation(rect, 20, 30), { dx: 20, dy: 30 })

  const huge = { id: 'h', kind: 'rect', x: 0, y: 0, w: 2000, h: 2000, stroke: '#000', fill: 'none', strokeWidth: 2 }
  const clamped = clampTranslation(huge, -1000, 1000)
  assert.equal(clamped.dx, -400)
  assert.ok(Math.abs(clamped.dy) === 0)
})

test('registers the right-Sidebar page, its command, and its guide card', async () => {
  const documents = installDocument()
  try {
    localeState.active = 'zh'
    const plugin = await loadPlugin()
    assert.deepEqual(plugin.inject, ['slots', 'locale', 'sessions', 'commandUi'])
    assert.equal(typeof plugin.apply, 'function')

    const harness = makeHarness()
    plugin.apply(harness.ctx)

    assert.equal(documents.length, 1, 'one stylesheet node is created')
    assert.equal(documents[0].tagName, 'STYLE')
    assert.equal(documents[0].attributes['data-dsh-drawing'], '')

    assert.equal(harness.locales.length, 1)
    assert.equal(harness.locales[0].ns, 'drawing')
    assert.equal(harness.locales[0].dicts.zh['command.title'], '绘画')
    assert.equal(harness.locales[0].dicts.en['command.title'], 'Drawing')
    assert.equal(harness.locales[0].dicts.zh['tab.title'], '绘画')

    assert.equal(harness.contributions.length, 1, 'exactly one command is registered')
    const command = harness.contributions[0]
    assert.equal(command.name, 'draw')
    assert.equal(command.ui.kind, 'action')
    assert.equal(command.label(), 'command.title')
    assert.equal(command.description(), 'command.description')
    assert.equal(typeof command.icon, 'function')
    assert.equal(command.available({ sessionId: 's-1' }), true)
    // The localized label differs from the command name, so the host slash menu
    // paints `draw` as the gray alias beside 绘画 (the 询问 ask pattern).
    assert.notEqual(harness.locales[0].dicts.zh['command.title'].toLowerCase(), command.name.toLowerCase())

    // The action consumes the token and opens (or focuses) the right-Sidebar page.
    command.ui.run({ sessionId: 'session-1' })
    assert.deepEqual(harness.opened, ['drawing'])

    // Stage one: the page type, with one guide card whose entry opens it.
    assert.equal(harness.tabTypes.length, 1)
    const type = harness.tabTypes[0]
    assert.equal(type.id, 'dsh-drawing')
    assert.equal(type.kind, 'drawing')
    assert.equal(type.priority, 'extension')
    assert.equal(type.keepMounted, true)
    assert.equal(type.patterns, undefined, 'a page type claims no resource address')
    assert.equal(type.title(), 'tab.title')
    assert.equal(type.guide.length, 1)
    assert.equal(type.guide[0].id, 'canvas')
    assert.equal(type.guide[0].order, 15)
    assert.equal(type.guide[0].title(), 'guide.title')
    assert.equal(type.guide[0].description(), 'guide.description')
    assert.equal(typeof type.guide[0].icon, 'function')

    // Stage two: the body, keyed by the type's own id.
    assert.equal(harness.registrations.length, 1)
    const body = harness.registrations[0]
    assert.equal(body.options.name, 'sidebar.right.pane.tab')
    assert.equal(body.options.key, 'dsh-drawing')
    assert.equal(body.options.locale, 'drawing')
    assert.equal(typeof body.component, 'function')
    assert.equal(
      harness.registrations.some(({ options }) => options.name === 'shell.overlay'),
      false,
      'no modal host is registered',
    )
  } finally {
    delete globalThis.document
  }
})

test('registers nothing at all without the right-Sidebar services', async () => {
  const documents = installDocument()
  try {
    const plugin = await loadPlugin()
    const harness = makeHarness({ sidebar: false })
    plugin.apply(harness.ctx)

    assert.equal(documents.length, 0, 'no stylesheet is injected')
    assert.equal(harness.locales.length, 0)
    assert.equal(harness.contributions.length, 0)
    assert.equal(harness.tabTypes.length, 0)
    assert.equal(harness.registrations.length, 0)
    assert.equal(harness.effects.length, 0)
  } finally {
    delete globalThis.document
  }
})

test('reports a failure through the composer when the panel cannot open', async () => {
  const plugin = await loadPlugin()
  const notices = []
  const input = {
    addAttachments: () => true,
    notify: (level, text) => { notices.push({ level, text }) },
  }
  const conversation = { createDrafts: () => [], input: { for: () => input } }
  const scope = { get: (name) => (name === 'conversation' ? conversation : undefined) }
  const ctx = {
    sidebarRight: { openTab: () => { throw new Error('no on-screen session') } },
    sessions: { scope: () => scope },
  }
  const originalError = console.error
  console.error = () => {}
  try {
    plugin.__test__.openDrawing(ctx, 'session-1', (key) => key)
  } finally {
    console.error = originalError
  }
  assert.deepEqual(notices, [{ level: 'error', text: 'status.openFailed' }])
})

test('escapes XML and serializes every element kind on a white paper', async () => {
  const plugin = await loadPlugin()
  const { escapeXml, serializeScene } = plugin.__test__

  assert.equal(escapeXml(`<&>"'`), '&lt;&amp;&gt;&quot;&apos;')

  const elements = [
    { id: 's', kind: 'stroke', points: [[10, 10], [20, 20]], stroke: '#112233', fill: 'none', strokeWidth: 4 },
    { id: 'l', kind: 'line', x1: 0, y1: 0, x2: 10, y2: 10, stroke: '#112233', fill: 'none', strokeWidth: 2 },
    { id: 'a', kind: 'arrow', x1: 0, y1: 0, x2: 10, y2: 10, stroke: '#112233', fill: 'none', strokeWidth: 2 },
    { id: 'r', kind: 'rect', x: 1, y: 2, w: 30, h: 40, stroke: '#112233', fill: '#445566', strokeWidth: 3 },
    { id: 'e', kind: 'ellipse', cx: 50, cy: 50, rx: 20, ry: 10, stroke: '#112233', fill: 'none', strokeWidth: 3 },
    { id: 't', kind: 'text', x: 5, y: 6, text: '<绘图 & "test">', size: 22, stroke: '#112233', fill: 'none', strokeWidth: 0 },
  ]
  const svg = serializeScene(elements)
  assert.match(svg, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg"/)
  assert.ok(svg.includes('width="1600" height="1000" viewBox="0 0 1600 1000"'))
  assert.ok(svg.includes('fill="#ffffff"'))
  assert.ok(svg.includes('<path'))
  assert.ok(svg.includes('<line'))
  assert.ok(svg.includes('<polygon'))
  assert.ok(svg.includes('<rect'))
  assert.ok(svg.includes('<ellipse'))
  assert.ok(svg.includes('&lt;绘图 &amp; &quot;test&quot;&gt;'))
  assert.equal(svg.includes('<绘图'), false, 'text is escaped')
  assert.equal(svg.includes('dshdw-selection'), false, 'selection chrome is never exported')
  assert.equal(svg.includes('dshdw-empty'), false, 'empty-state chrome is never exported')
})

test('translates every element kind and measures text bounds', async () => {
  const plugin = await loadPlugin()
  const { translateElement, elementBounds } = plugin.__test__

  const stroke = { id: 's', kind: 'stroke', points: [[0, 0], [4, 6]], stroke: '#000', fill: 'none', strokeWidth: 2 }
  assert.deepEqual(translateElement(stroke, 3, -2).points, [[3, -2], [7, 4]])

  const line = { id: 'l', kind: 'line', x1: 0, y1: 0, x2: 5, y2: 5, stroke: '#000', fill: 'none', strokeWidth: 2 }
  assert.deepEqual(translateElement(line, 1, 2), { ...line, x1: 1, y1: 2, x2: 6, y2: 7 })

  const rect = { id: 'r', kind: 'rect', x: 1, y: 2, w: 3, h: 4, stroke: '#000', fill: 'none', strokeWidth: 2 }
  assert.deepEqual(translateElement(rect, 5, 6), { ...rect, x: 6, y: 8 })

  const ellipse = { id: 'e', kind: 'ellipse', cx: 5, cy: 5, rx: 2, ry: 3, stroke: '#000', fill: 'none', strokeWidth: 2 }
  assert.deepEqual(translateElement(ellipse, 1, 1), { ...ellipse, cx: 6, cy: 6 })

  const text = { id: 't', kind: 'text', x: 5, y: 5, text: 'hi', size: 20, stroke: '#000', fill: 'none', strokeWidth: 0 }
  assert.deepEqual(translateElement(text, 2, 3), { ...text, x: 7, y: 8 })

  const bounds = elementBounds({ ...text, text: '绘画ab', size: 20 })
  assert.equal(bounds.x, 5)
  assert.equal(bounds.y, 5)
  assert.ok(bounds.w > 40)
  assert.equal(bounds.h, 26)
})

test('hit-tests topmost elements, segments, and shapes', async () => {
  const plugin = await loadPlugin()
  const { hitTest, distanceToSegment } = plugin.__test__

  assert.equal(distanceToSegment(0, 2, 0, 0, 10, 0), 2)
  assert.equal(distanceToSegment(11, 0, 0, 0, 10, 0), 1)

  const lower = { id: 'lower', kind: 'rect', x: 0, y: 0, w: 100, h: 100, stroke: '#000', fill: 'none', strokeWidth: 2 }
  const upper = { id: 'upper', kind: 'rect', x: 20, y: 20, w: 40, h: 40, stroke: '#000', fill: '#fff', strokeWidth: 2 }
  assert.equal(hitTest([lower, upper], { x: 30, y: 30 }).id, 'upper')
  assert.equal(hitTest([lower, upper], { x: 90, y: 90 }).id, 'lower')
  assert.equal(hitTest([lower, upper], { x: 200, y: 200 }), undefined)

  const line = { id: 'line', kind: 'line', x1: 0, y1: 0, x2: 10, y2: 0, stroke: '#000', fill: 'none', strokeWidth: 2 }
  assert.equal(hitTest([line], { x: 5, y: 2 }).id, 'line')
  assert.equal(hitTest([line], { x: 5, y: 9 }), undefined)

  const ellipse = { id: 'ellipse', kind: 'ellipse', cx: 50, cy: 50, rx: 20, ry: 10, stroke: '#000', fill: 'none', strokeWidth: 2 }
  assert.equal(hitTest([ellipse], { x: 50, y: 50 }).id, 'ellipse')
  assert.equal(hitTest([ellipse], { x: 90, y: 50 }), undefined)
})

test('marquee-selects intersecting elements and moves them together', async () => {
  const plugin = await loadPlugin()
  const { marqueeRect, elementsInBox, clampTranslationMany, moveElements } = plugin.__test__

  assert.deepEqual(marqueeRect({ x: 10, y: 20 }, { x: 0, y: 5 }), { x: 0, y: 5, w: 10, h: 15 })
  assert.deepEqual(marqueeRect({ x: 3, y: 4 }, { x: 9, y: 8 }), { x: 3, y: 4, w: 6, h: 4 })

  const elements = [
    { id: 'in', kind: 'rect', x: 10, y: 10, w: 40, h: 40, stroke: '#000', fill: 'none', strokeWidth: 2 },
    { id: 'out', kind: 'rect', x: 200, y: 200, w: 40, h: 40, stroke: '#000', fill: 'none', strokeWidth: 2 },
    { id: 'line', kind: 'line', x1: 300, y1: 300, x2: 360, y2: 360, stroke: '#000', fill: 'none', strokeWidth: 2 },
    { id: 'text', kind: 'text', x: 400, y: 400, text: 'hi', size: 20, stroke: '#000', fill: 'none', strokeWidth: 0 },
  ]
  assert.deepEqual(elementsInBox(elements, { x: 20, y: 20, w: 10, h: 10 }), ['in'])
  assert.deepEqual(elementsInBox(elements, { x: 0, y: 0, w: 500, h: 500 }), ['in', 'out', 'line', 'text'])
  // Boxes that only touch an edge do not overlap.
  assert.deepEqual(elementsInBox(elements, { x: 60, y: 10, w: 20, h: 20 }), [])

  // A group keeps every member on the paper: the tightest member wins.
  const pair = [
    { id: 'a', kind: 'rect', x: 10, y: 10, w: 100, h: 100, stroke: '#000', fill: 'none', strokeWidth: 2 },
    { id: 'b', kind: 'rect', x: 100, y: 100, w: 100, h: 100, stroke: '#000', fill: 'none', strokeWidth: 2 },
  ]
  assert.deepEqual(clampTranslationMany(pair, -1000, -1000), { dx: -10, dy: -10 })
  assert.deepEqual(clampTranslationMany(pair, 5000, 5000), { dx: 1400, dy: 800 })
  assert.deepEqual(clampTranslationMany(pair, 20, -5), { dx: 20, dy: -5 })
  assert.deepEqual(clampTranslationMany([], 20, 20), { dx: 0, dy: 0 })

  const moved = moveElements(pair, ['b'], 7, -3)
  assert.deepEqual(moved.map((el) => el.id), ['a', 'b'])
  assert.equal(moved[0], pair[0], 'unselected elements keep their reference')
  assert.deepEqual({ x: moved[1].x, y: moved[1].y }, { x: 107, y: 97 })
  assert.equal(moveElements(pair, [], 7, -3), pair)
})

test('constrains drags and computes arrow heads', async () => {
  const plugin = await loadPlugin()
  const { constrainBox, constrainLine, arrowHead } = plugin.__test__

  assert.deepEqual(constrainBox(0, 0, 10, 4), { x2: 10, y2: 10 })
  assert.deepEqual(constrainBox(0, 0, -10, -4), { x2: -10, y2: -10 })
  assert.deepEqual(constrainBox(0, 0, 4, 10), { x2: 10, y2: 10 })

  const snapped = constrainLine(0, 0, 10, 1)
  assert.ok(Math.abs(snapped.x2 - Math.hypot(10, 1)) < 1e-9)
  assert.ok(Math.abs(snapped.y2) < 1e-9)

  const head = arrowHead(0, 0, 100, 0, 4)
  assert.equal(head.split(' ').length, 3)
  assert.ok(head.startsWith('100,0'))
})

test('computes attachment names and matrix round-trips', async () => {
  const plugin = await loadPlugin()
  const { attachmentFileName, applyMatrix, applyInverseMatrix } = plugin.__test__

  assert.equal(
    attachmentFileName(new Date(2026, 10, 30, 22, 5, 7)),
    'dsh-drawing-20261130-220507.png',
  )

  const matrix = { a: 2, b: 0, c: 0, d: 3, e: 10, f: 20 }
  const screen = applyMatrix(matrix, 4, 5)
  assert.deepEqual(screen, { x: 18, y: 35 })
  const back = applyInverseMatrix(matrix, screen.x, screen.y)
  assert.ok(Math.abs(back.x - 4) < 1e-9)
  assert.ok(Math.abs(back.y - 5) < 1e-9)
  assert.equal(applyInverseMatrix({ ...matrix, a: 0, d: 0 }, 10, 20), null)
})

test('maintains bounded undo and redo stacks', async () => {
  const plugin = await loadPlugin()
  const { pushPast, undoScene, redoScene } = plugin.__test__

  const past = pushPast([], ['snapshot-1'])
  assert.deepEqual(past, [['snapshot-1']])

  const undone = undoScene(['current'], past, [])
  assert.deepEqual(undone.elements, ['snapshot-1'])
  assert.deepEqual(undone.past, [])
  assert.deepEqual(undone.future, [['current']])

  const redone = redoScene(undone.elements, undone.past, undone.future)
  assert.deepEqual(redone.elements, ['current'])
  assert.deepEqual(redone.past, [['snapshot-1']])
  assert.deepEqual(redone.future, [])

  assert.equal(undoScene([], [], []), null)
  assert.equal(redoScene([], [], []), null)
})

test('sanitizes stored scenes and rejects malformed elements', async () => {
  const plugin = await loadPlugin()
  const { sanitizeScene, sanitizeElement } = plugin.__test__

  assert.deepEqual(sanitizeScene(null), [])
  assert.deepEqual(sanitizeScene({ elements: [] }), [])
  assert.deepEqual(sanitizeScene([null, 3, 'x', {}]), [])

  const cleaned = sanitizeScene([
    { id: 'ok', kind: 'rect', x: 1, y: 2, w: 30, h: 40, stroke: '#123456', fill: '#abcdef', strokeWidth: 4 },
    { id: 'bad', kind: 'rect', x: 1, y: 2, w: 0, h: 40 },
    { id: 'text', kind: 'text', x: 1, y: 2, text: '  ', size: 20 },
    { id: 'text2', kind: 'text', x: 1, y: 2, text: 'ok', size: 20, stroke: 'not-a-color' },
  ])
  assert.equal(cleaned.length, 2)
  assert.equal(cleaned[0].kind, 'rect')
  assert.equal(cleaned[0].stroke, '#123456')
  assert.equal(cleaned[1].kind, 'text')
  assert.equal(cleaned[1].stroke, '#16181D')

  const stroke = sanitizeElement({
    kind: 'stroke', points: [[1, 2], ['x', 3], [4, 5]], stroke: '#fff', strokeWidth: 999,
  })
  assert.equal(stroke.points.length, 2)
  assert.equal(stroke.strokeWidth, 32)
  assert.equal(stroke.stroke, '#fff')
  assert.equal(stroke.fill, 'none')
})

test('puts Excalidraw first and makes it the default canvas mode', async () => {
  const plugin = await loadPlugin()
  const { CANVAS_MODES, DEFAULT_MODE, DRAWIO_CONFIG_ROUTE } = plugin.__test__

  assert.deepEqual(CANVAS_MODES.map((mode) => mode.id), ['excalidraw', 'drawio'])
  assert.deepEqual(CANVAS_MODES.map((mode) => mode.label), ['mode.excalidraw', 'mode.drawio'])
  assert.equal(DEFAULT_MODE, 'excalidraw')
  assert.equal(CANVAS_MODES[0].id, DEFAULT_MODE)
  assert.equal(DRAWIO_CONFIG_ROUTE, '/dsh-drawing/drawio')
})

test('recognizes draw.io content and accepts only loopback editor origins', async () => {
  const plugin = await loadPlugin()
  const { drawioHasContent, checkedDrawioBaseUrl } = plugin.__test__

  const blank = '<mxfile><diagram id="p1"><mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/></root></mxGraphModel></diagram></mxfile>'
  assert.equal(drawioHasContent(''), false)
  assert.equal(drawioHasContent(blank), false)
  assert.equal(drawioHasContent(blank.replace('/><mxCell id="1"', '/><mxCell id="2" vertex="1" parent="1"/><mxCell id="1"')), true)
  assert.equal(drawioHasContent('<mxfile><diagram compressed="true">abc</diagram></mxfile>'), true)

  assert.equal(checkedDrawioBaseUrl('http://127.0.0.1:4321/'), 'http://127.0.0.1:4321/')
  assert.equal(checkedDrawioBaseUrl('http://localhost:4321/'), 'http://localhost:4321/')
  assert.equal(checkedDrawioBaseUrl('https://embed.diagrams.net/'), null)
  assert.equal(checkedDrawioBaseUrl('http://127.0.0.1:4321/drawio/'), null)
  assert.equal(checkedDrawioBaseUrl('http://user:pass@127.0.0.1:4321/'), null)
  assert.equal(checkedDrawioBaseUrl('http://example.com/'), null)
})

test('decodes draw.io PNG data URIs and rejects other data', async () => {
  const plugin = await loadPlugin()
  const { dataUriToPngBlob } = plugin.__test__

  const blob = dataUriToPngBlob('data:image/png;base64,aGVsbG8=')
  assert.equal(blob.type, 'image/png')
  assert.equal(blob.size, 5)
  assert.equal(await blob.text(), 'hello')
  assert.equal(dataUriToPngBlob('data:image/svg+xml;base64,aGVsbG8='), null)
  assert.equal(dataUriToPngBlob('not-a-data-uri'), null)
  assert.equal(dataUriToPngBlob(null), null)
  assert.equal(dataUriToPngBlob('data:image/png;base64,***'), null)
})

test('only local DSH pages can reach the loopback draw.io server', async () => {
  const plugin = await loadPlugin()
  const { isLocalUiAddress } = plugin.__test__

  assert.equal(isLocalUiAddress('http://127.0.0.1:54566/'), true)
  assert.equal(isLocalUiAddress('http://localhost:54566/session'), true)
  assert.equal(isLocalUiAddress('http://[::1]:54566/'), true)
  assert.equal(isLocalUiAddress('dsh-app://app/'), true)
  assert.equal(isLocalUiAddress('https://192.168.1.20:54566/'), false)
  assert.equal(isLocalUiAddress('https://dsh.example.com/'), false)
  assert.equal(isLocalUiAddress('not a url'), false)
})

test('normalizes an Excalidraw file and rejects malformed documents', async () => {
  const plugin = await loadPlugin()
  const { readExcalidrawDocument } = plugin.__test__

  const restored = readExcalidrawDocument(JSON.stringify({
    type: 'excalidraw',
    elements: [{ id: 'a', isDeleted: false }, { id: 'b', isDeleted: true }],
    appState: { viewBackgroundColor: '#000000', theme: 'dark', showWelcomeScreen: true, zoom: { value: 2 } },
    files: { f1: { id: 'f1' } },
  }))
  assert.equal(restored.elements.length, 2)
  assert.equal(restored.files.f1.id, 'f1')
  assert.equal(restored.appState.viewBackgroundColor, '#ffffff')
  assert.equal(restored.appState.theme, 'light')
  assert.equal(restored.appState.showWelcomeScreen, false)
  assert.equal(restored.scrollToContent, true)
  assert.equal(restored.source, 'dsh-drawing')

  assert.throws(() => readExcalidrawDocument('not json'), (error) => error.code === 'corrupt')
  assert.throws(() => readExcalidrawDocument(JSON.stringify({ elements: 'nope' })), (error) => error.code === 'corrupt')
})

test('attaches one mode-named PNG through the shared composer path', async () => {
  const plugin = await loadPlugin()
  const { attachPngBlob, attachmentFileName } = plugin.__test__

  const drafts = []
  const attached = []
  const released = []
  const input = {
    addAttachments: (ids) => { attached.push(...ids); return true },
    state: { getSnapshot: () => ({ phase: 'idle' }) },
  }
  const conversation = {
    createDrafts: (_sessionId, files, ordinary) => {
      drafts.push({ files, ordinary })
      return files.map((_file, index) => ({ id: `draft-${drafts.length}-${index}` }))
    },
    releaseDraftAttachments: (items) => { released.push(...items) },
  }
  conversation.input = { for: () => input }
  const scope = { get: (name) => (name === 'conversation' ? conversation : undefined) }
  const ctx = {
    sessions: { scope: () => scope, binding: () => ({ session: { getSnapshot: () => ({ subagent: null }) } }) },
  }

  const blob = new Blob([new Uint8Array([137, 80, 78, 71])], { type: 'image/png' })
  await attachPngBlob(ctx, 'session-1', blob, 'excalidraw')
  assert.equal(drafts.length, 1)
  assert.equal(drafts[0].files.length, 1)
  assert.match(drafts[0].files[0].name, /^dsh-excalidraw-\d{8}-\d{6}\.png$/)
  assert.equal(drafts[0].files[0].type, 'image/png')
  assert.equal(attached.length, 1)
  assert.equal(released.length, 0)

  assert.match(attachmentFileName(new Date(2026, 10, 30, 22, 5, 7), 'drawio'), /^dsh-drawio-20261130-220507\.png$/)

  input.state.getSnapshot = () => ({ phase: 'sending' })
  await assert.rejects(attachPngBlob(ctx, 'session-1', blob, 'drawio'), (error) => error.code === 'busy')
  assert.equal(drafts.length, 1)

  input.state.getSnapshot = () => ({ phase: 'idle' })
  input.addAttachments = () => false
  await assert.rejects(attachPngBlob(ctx, 'session-1', blob, 'drawio'), (error) => error.code === 'busy')
  assert.equal(released.length, 1)

  await assert.rejects(attachPngBlob({ sessions: { scope: () => undefined } }, 'session-1', blob), (error) => error.code === 'session')
})
