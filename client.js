/**
 * dsh-drawing — Client half.
 *
 * Registers a client-owned slash command (`draw`, displayed as 绘画 / Drawing)
 * through `ctx.commandUi`. The localized label differs from the command name,
 * so the host menu paints `draw` as the gray alias exactly like 权限 permission.
 * A bare invocation consumes the command token and opens the drawing page in the
 * right Sidebar: a native tab type registered through `ctx.sidebarRightTabs` and
 * rendered in the `sidebar.right.pane.tab` seat, so the conversation stays usable
 * beside the canvas. Drawing is local SVG; the bottom-right action rasterizes the
 * scene to a white-background PNG and appends it to the current composer draft
 * through the Conversation service, leaving the panel open.
 *
 * The command is client-only: nothing is written to the Host command catalog,
 * the session log, or a model request. Each session's scene is cached in memory
 * and in this browser's localStorage. Everything this plugin contributes lives
 * inside `ctx.inject(['sidebarRight', 'sidebarRightTabs'], …)`: without the right
 * Sidebar the plugin registers no command, no card, no copy and no style.
 *
 * @module dsh-drawing/client
 */

window.__ModuleLoader__.load({
  id: 'dsh-drawing',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useEffect, useRef, useState } = React

    /** Dictionary namespace owned by this plugin. */
    const NS = 'drawing'
    /** Client-owned command name; the Chinese label 绘画 is shown with `draw` as its alias. */
    const COMMAND = 'draw'
    /** Right-Sidebar page type: the kind `openTab` names, and the id both seats key on. */
    const TAB_KIND = 'drawing'
    const TAB_ID = 'dsh-drawing'
    /** Logical paper size. */
    const CANVAS_W = 1600
    const CANVAS_H = 1000
    /** Raster export scale, with a 1× fallback when the PNG is too large. */
    const EXPORT_SCALE = 2
    const FALLBACK_SCALE = 1
    const MAX_PNG_BYTES = 8 * 1024 * 1024
    const EXPORT_TIMEOUT_MS = 15_000
    /** Undo depth and scene limits. */
    const MAX_HISTORY = 50
    const MAX_ELEMENTS = 2000
    const MAX_POINTS = 4000
    const MAX_TEXT = 500
    /** Browser persistence. */
    const STORAGE_PREFIX = 'dsh-drawing:v1:'
    const STORAGE_MAX_CHARS = 400_000
    const SCENE_SESSION_LIMIT = 12
    /** Lazy editor chunks and the local draw.io discovery route. */
    const DRAWIO_CHUNK = './client.drawio.js'
    const EXCALIDRAW_CHUNK = './client.excalidraw.js'
    const DRAWIO_CONFIG_ROUTE = '/dsh-drawing/drawio'
    /** IndexedDB documents owned by the draw.io and Excalidraw tabs. */
    const DOCUMENT_DB_NAME = 'dsh-drawing'
    const DOCUMENT_STORE_NAME = 'documents'
    const DOCUMENT_VERSION = 1
    const EDITOR_SAVE_DELAY_MS = 500
    const EDITOR_LOAD_TIMEOUT_MS = 20_000
    const EDITOR_EXPORT_TIMEOUT_MS = 30_000
    const EDITOR_MAX_EDGE = 4096
    /** Drawing interaction tolerances. */
    const HIT_TOLERANCE = 8
    const POINT_MIN_DISTANCE = 1.2
    const MOVE_MIN_DISTANCE = 1
    const MARQUEE_MIN_SIZE = 3
    const SHAPE_MIN_SIZE = 1.5
    /** Paper text font; mirrored in the exported SVG. */
    const FONT_FAMILY = "system-ui, -apple-system, 'PingFang SC', 'Microsoft YaHei', sans-serif"
    /** Colors offered by the toolbar; the native picker allows anything else. */
    const PALETTE = [
      '#16181D', '#6B7280', '#E5484D', '#F76B15', '#F5B301',
      '#2E9E5B', '#4D6BFE', '#8E4EC6',
    ]
    const STROKE_WIDTHS = [2, 4, 8]
    const TEXT_SIZES = [16, 22, 30, 40]
    const TOOLS = ['select', 'pen', 'line', 'arrow', 'rect', 'ellipse', 'text', 'eraser']
    const TOOL_SHORTCUTS = {
      select: 'V', pen: 'P', line: 'L', arrow: 'A', rect: 'R', ellipse: 'O', text: 'T', eraser: 'E',
    }
    const TOOL_KEYS = {
      v: 'select', p: 'pen', l: 'line', a: 'arrow', r: 'rect', o: 'ellipse', t: 'text', e: 'eraser',
    }
    /** Tool/color state survives closing the tab (but not a plugin reload). */
    const preferences = {
      tool: 'pen',
      stroke: '#16181D',
      fill: '#93C5FD',
      fillOn: false,
      strokeWidth: 4,
      textSize: 30,
    }

    // ── copy ──────────────────────────────────────────────────────────────────

    const zh = {
      'command.title': '绘画',
      'command.description': '在右侧栏打开画布，切换 Excalidraw、draw.io，画好后把图片加入当前消息',
      'tab.title': '绘画',
      'guide.title': '绘画',
      'guide.description': '在对话旁边用 Excalidraw 或 draw.io 画图，画好加入消息',
      'tabs.label': '画布类型',
      'mode.drawio': 'draw.io',
      'mode.excalidraw': 'Excalidraw',
      'editor.loading.drawio': '正在加载 draw.io…',
      'editor.loading.excalidraw': '正在加载 Excalidraw…',
      'editor.loadFailed.drawio': '无法加载本地 draw.io 编辑器，请重试',
      'editor.loadFailed.excalidraw': '无法加载 Excalidraw，请重试',
      'editor.timeout.drawio': 'draw.io 加载超时，请重试',
      'editor.timeout.excalidraw': 'Excalidraw 加载超时，请重试',
      'editor.remote.drawio': 'draw.io 只能在运行 DSH 的这台机器上使用；请改用 Excalidraw',
      'editor.renderFailed': '编辑器出错，请重试',
      'editor.retry': '重试',
      'editor.title.drawio': 'draw.io 编辑器',
      'editor.hint.drawio': '在 draw.io 中绘制，完成后加入消息',
      'editor.hint.excalidraw': '在 Excalidraw 中绘制，完成后加入消息',
      'editor.storageFailed': '本机保存失败，关闭页面可能丢失内容',
      'editor.documentInvalid': '本地文档无法读取，已保留原内容',
      'editor.empty': '画布还是空的，先画点内容再加入消息',
      'editor.lang': 'zh-CN',
      'canvas.label': '绘画画布',
      'canvas.empty': '选择上方工具开始绘画',
      'toolbar.label': '绘画工具',
      'tool.select': '选择',
      'tool.pen': '画笔',
      'tool.line': '直线',
      'tool.arrow': '箭头',
      'tool.rect': '矩形',
      'tool.ellipse': '椭圆',
      'tool.text': '文本',
      'tool.eraser': '橡皮',
      'hint.select': '点击选中；空白处拖出选框多选，Shift 点击加选；拖动移动选中内容',
      'hint.pen': '按住拖动绘制线条',
      'hint.line': '拖动画直线，Shift 吸附 45°',
      'hint.arrow': '拖动画箭头，Shift 吸附 45°',
      'hint.rect': '拖动画矩形，Shift 画正方形',
      'hint.ellipse': '拖动画椭圆，Shift 画正圆',
      'hint.text': '点击画布输入文字，Enter 提交，Esc 取消',
      'hint.eraser': '点击元素删除整个元素',
      'width.label': '线宽',
      'width.thin': '细',
      'width.medium': '中',
      'width.thick': '粗',
      'color.stroke': '描边',
      'color.fill': '填充',
      'color.fillOn': '启用填充',
      'color.palette': '颜色',
      'text.size': '字号',
      'text.input': '文字内容',
      'action.undo': '撤销',
      'action.redo': '重做',
      'action.delete': '删除选中',
      'action.selectAll': '全选',
      'action.clear': '清空',
      'action.clearConfirm': '再点一次清空',
      'action.attach': '加入消息',
      'action.attaching': '正在生成…',
      'shortcuts.title': '快捷键',
      'shortcuts.close': '关闭快捷键',
      'shortcuts.help': '快捷键帮助',
      'shortcuts.hint': '按 ? 关闭；Esc 也可关闭',
      'shortcuts.strokeColors': '描边颜色',
      'shortcuts.fillColors': '填充颜色',
      'shortcuts.strokePicker': '自定义描边色',
      'shortcuts.fillPicker': '自定义填充色',
      'shortcuts.nudge': '微移选中元素',
      'shortcuts.editText': '编辑选中的文字',
      'shortcuts.marquee': '框选（空白处拖动）',
      'shortcuts.addSelect': '加选 / 减选（Shift 点击）',
      'shortcuts.escape': '取消选中或文字编辑',
      'status.busy': '输入框正忙，请稍后再试',
      'status.session': '无法访问当前会话的输入框',
      'status.export': '生成图片失败，请重试',
      'status.decode': '图片解码失败，请重试',
      'status.canvas': '当前浏览器无法创建画布',
      'status.encode': '图片编码失败，请重试',
      'status.generic': '加入附件失败，请重试',
      'status.clearArmed': '再点一次「清空」确认删除全部内容',
      'status.cleared': '已清空，可撤销',
      'status.added': '已加入消息，可继续画或关闭面板',
      'status.openFailed': '无法打开绘画面板，请重试',
      'count.elements': '元素：{count}',
    }

    const en = {
      'command.title': 'Drawing',
      'command.description': 'Open a canvas in the right Sidebar with Excalidraw and draw.io tabs, then add the image to this message',
      'tab.title': 'Drawing',
      'guide.title': 'Drawing',
      'guide.description': 'Draw beside the conversation with Excalidraw or draw.io, then add it to a message',
      'tabs.label': 'Canvas type',
      'mode.drawio': 'draw.io',
      'mode.excalidraw': 'Excalidraw',
      'editor.loading.drawio': 'Loading draw.io…',
      'editor.loading.excalidraw': 'Loading Excalidraw…',
      'editor.loadFailed.drawio': 'Could not load the local draw.io editor; try again',
      'editor.loadFailed.excalidraw': 'Could not load Excalidraw; try again',
      'editor.timeout.drawio': 'draw.io took too long to load; try again',
      'editor.timeout.excalidraw': 'Excalidraw took too long to load; try again',
      'editor.remote.drawio': 'The local draw.io editor is only available on the machine running DSH; use Excalidraw here',
      'editor.renderFailed': 'The editor failed; try again',
      'editor.retry': 'Retry',
      'editor.title.drawio': 'draw.io editor',
      'editor.hint.drawio': 'Draw in draw.io, then add the image to the message',
      'editor.hint.excalidraw': 'Draw in Excalidraw, then add the image to the message',
      'editor.storageFailed': 'Local saving failed; content may be lost when this page closes',
      'editor.documentInvalid': 'The local document could not be read; the original data was kept',
      'editor.empty': 'The canvas is empty; add something before attaching it',
      'editor.lang': 'en',
      'canvas.label': 'Drawing canvas',
      'canvas.empty': 'Pick a tool above and start drawing',
      'toolbar.label': 'Drawing tools',
      'tool.select': 'Select',
      'tool.pen': 'Pen',
      'tool.line': 'Line',
      'tool.arrow': 'Arrow',
      'tool.rect': 'Rectangle',
      'tool.ellipse': 'Ellipse',
      'tool.text': 'Text',
      'tool.eraser': 'Eraser',
      'hint.select': 'Click to select; drag on empty paper to marquee-select, Shift+click to add; drag to move',
      'hint.pen': 'Drag to sketch a line',
      'hint.line': 'Drag to draw a line; Shift snaps to 45°',
      'hint.arrow': 'Drag to draw an arrow; Shift snaps to 45°',
      'hint.rect': 'Drag to draw a rectangle; Shift for a square',
      'hint.ellipse': 'Drag to draw an ellipse; Shift for a circle',
      'hint.text': 'Click the canvas to type; Enter commits, Esc cancels',
      'hint.eraser': 'Click an element to remove it',
      'width.label': 'Stroke width',
      'width.thin': 'Thin',
      'width.medium': 'Medium',
      'width.thick': 'Thick',
      'color.stroke': 'Stroke',
      'color.fill': 'Fill',
      'color.fillOn': 'Enable fill',
      'color.palette': 'Colors',
      'text.size': 'Size',
      'text.input': 'Text content',
      'action.undo': 'Undo',
      'action.redo': 'Redo',
      'action.delete': 'Delete selection',
      'action.selectAll': 'Select all',
      'action.clear': 'Clear',
      'action.clearConfirm': 'Click again to clear',
      'action.attach': 'Add to message',
      'action.attaching': 'Generating…',
      'shortcuts.title': 'Shortcuts',
      'shortcuts.close': 'Close shortcuts',
      'shortcuts.help': 'Keyboard shortcuts',
      'shortcuts.hint': 'Press ? to close; Esc also closes',
      'shortcuts.strokeColors': 'Stroke color',
      'shortcuts.fillColors': 'Fill color',
      'shortcuts.strokePicker': 'Custom stroke color',
      'shortcuts.fillPicker': 'Custom fill color',
      'shortcuts.nudge': 'Nudge selection',
      'shortcuts.editText': 'Edit selected text',
      'shortcuts.marquee': 'Marquee-select (drag on empty paper)',
      'shortcuts.addSelect': 'Add or remove from the selection (Shift+click)',
      'shortcuts.escape': 'Cancel the selection or text edit',
      'status.busy': 'The composer is busy; try again in a moment',
      'status.session': 'The current session input is unavailable',
      'status.export': 'Could not generate the image; try again',
      'status.decode': 'Could not decode the image; try again',
      'status.canvas': 'This browser cannot create a drawing canvas',
      'status.encode': 'Could not encode the image; try again',
      'status.generic': 'Could not add the attachment; try again',
      'status.clearArmed': 'Click Clear again to remove everything',
      'status.cleared': 'Cleared; undo to restore',
      'status.added': 'Added to the message; keep drawing or close the panel',
      'status.openFailed': 'Could not open the drawing panel; try again',
      'count.elements': 'Elements: {count}',
    }

    /** Every shipped locale falls back to English copy. */
    const dictionaries = { zh, en, ja: en, es: en, fr: en, de: en, ru: en, pt: en }

    // ── pure geometry and scene model ─────────────────────────────────────────

    let elementSeq = 0
    let editorSeq = 0

    /** @returns a fresh element id. */
    function nextElementId() {
      elementSeq += 1
      return `dshdw-${elementSeq.toString(36)}-${(Date.now() % 100000).toString(36)}`
    }

    /** @param value - candidate @param min - lower bound @param max - upper bound @returns clamped value. */
    function clamp(value, min, max) {
      return value < min ? min : value > max ? max : value
    }

    /** @param value - number @returns value rounded to two decimals. */
    function n(value) {
      return Math.round(value * 100) / 100
    }

    /** @returns the next value in a cyclic list. */
    function cycleValue(values, current, direction) {
      const index = values.indexOf(current)
      const base = index === -1 ? 0 : index
      return values[(base + direction + values.length) % values.length]
    }

    /** @returns whether the client runs on a Mac-style keyboard. */
    function isMacPlatform() {
      try {
        return typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform)
      } catch {
        return false
      }
    }

    /** @param value - finite-number candidate @returns whether it is usable. */
    function finiteNumber(value) {
      return typeof value === 'number' && Number.isFinite(value)
    }

    const COLOR_PATTERN = /^#[0-9a-fA-F]{3,8}$/

    /** @param value - candidate @param fallback - color used for invalid input @returns a validated hex color. */
    function safeColor(value, fallback = '#16181D') {
      return typeof value === 'string' && COLOR_PATTERN.test(value) ? value : fallback
    }

    /** @param value - fill candidate @returns a validated fill or `none`. */
    function safeFill(value) {
      return value === 'none' || (typeof value === 'string' && COLOR_PATTERN.test(value)) ? value : 'none'
    }

    /** @param value - arbitrary text @returns XML-escaped text. */
    function escapeXml(value) {
      return String(value).replace(/[&<>"']/g, (ch) => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;',
      })[ch])
    }

    /** @param ch - one character @returns whether it occupies a full CJK cell. */
    function isWideChar(ch) {
      return (ch.codePointAt(0) ?? 0) >= 0x2E80
    }

    /** @param text - text @param size - font size @returns approximate rendered width. */
    function textWidth(text, size) {
      let units = 0
      for (const ch of String(text)) units += isWideChar(ch) ? 1 : 0.56
      return units * size
    }

    /** @param el - drawing element @returns its axis-aligned bounds. */
    function elementBounds(el) {
      switch (el.kind) {
        case 'stroke': {
          if (el.points.length === 0) return { x: 0, y: 0, w: 0, h: 0 }
          let minX = Infinity; let minY = Infinity; let maxX = -Infinity; let maxY = -Infinity
          for (const [x, y] of el.points) {
            if (x < minX) minX = x
            if (y < minY) minY = y
            if (x > maxX) maxX = x
            if (y > maxY) maxY = y
          }
          return { x: minX, y: minY, w: Math.max(1, maxX - minX), h: Math.max(1, maxY - minY) }
        }
        case 'line':
        case 'arrow':
          return {
            x: Math.min(el.x1, el.x2), y: Math.min(el.y1, el.y2),
            w: Math.max(1, Math.abs(el.x2 - el.x1)), h: Math.max(1, Math.abs(el.y2 - el.y1)),
          }
        case 'rect':
          return { x: el.x, y: el.y, w: Math.max(1, el.w), h: Math.max(1, el.h) }
        case 'ellipse':
          return { x: el.cx - el.rx, y: el.cy - el.ry, w: Math.max(1, el.rx * 2), h: Math.max(1, el.ry * 2) }
        case 'text':
          return {
            x: el.x, y: el.y,
            w: Math.max(el.size * 0.6, textWidth(el.text, el.size)), h: el.size * 1.3,
          }
        default:
          return { x: 0, y: 0, w: 0, h: 0 }
      }
    }

    /** @param el - element @param dx - horizontal delta @param dy - vertical delta @returns a translated copy. */
    function translateElement(el, dx, dy) {
      switch (el.kind) {
        case 'stroke':
          return { ...el, points: el.points.map(([x, y]) => [x + dx, y + dy]) }
        case 'line':
        case 'arrow':
          return { ...el, x1: el.x1 + dx, y1: el.y1 + dy, x2: el.x2 + dx, y2: el.y2 + dy }
        case 'rect':
          return { ...el, x: el.x + dx, y: el.y + dy }
        case 'ellipse':
          return { ...el, cx: el.cx + dx, cy: el.cy + dy }
        case 'text':
          return { ...el, x: el.x + dx, y: el.y + dy }
        default:
          return el
      }
    }

    /** @returns a translation clamped so the element keeps covering the paper. */
    function clampTranslation(element, dx, dy) {
      const bounds = elementBounds(element)
      const lowX = Math.min(-bounds.x, CANVAS_W - (bounds.x + bounds.w))
      const highX = Math.max(-bounds.x, CANVAS_W - (bounds.x + bounds.w))
      const lowY = Math.min(-bounds.y, CANVAS_H - (bounds.y + bounds.h))
      const highY = Math.max(-bounds.y, CANVAS_H - (bounds.y + bounds.h))
      return { dx: clamp(dx, lowX, highX), dy: clamp(dy, lowY, highY) }
    }

    /** @returns a translation every listed element may take and stay on the paper. */
    function clampTranslationMany(elements, dx, dy) {
      if (elements.length === 0) return { dx: 0, dy: 0 }
      let lowX = -Infinity
      let highX = Infinity
      let lowY = -Infinity
      let highY = Infinity
      for (const element of elements) {
        const bounds = elementBounds(element)
        lowX = Math.max(lowX, Math.min(-bounds.x, CANVAS_W - (bounds.x + bounds.w)))
        highX = Math.min(highX, Math.max(-bounds.x, CANVAS_W - (bounds.x + bounds.w)))
        lowY = Math.max(lowY, Math.min(-bounds.y, CANVAS_H - (bounds.y + bounds.h)))
        highY = Math.min(highY, Math.max(-bounds.y, CANVAS_H - (bounds.y + bounds.h)))
      }
      // An element wider than the paper leaves no common delta; keep the group still.
      if (lowX > highX) lowX = highX = 0
      if (lowY > highY) lowY = highY = 0
      return { dx: clamp(dx, lowX, highX), dy: clamp(dy, lowY, highY) }
    }

    /** @returns the scene with every listed element translated by one delta. */
    function moveElements(elements, ids, dx, dy) {
      if (ids.length === 0) return elements
      const chosen = new Set(ids)
      return elements.map((element) => (
        chosen.has(element.id) ? translateElement(element, dx, dy) : element
      ))
    }

    /** @returns the positive-area rectangle spanned by two scene points. */
    function marqueeRect(from, to) {
      return {
        x: Math.min(from.x, to.x),
        y: Math.min(from.y, to.y),
        w: Math.abs(to.x - from.x),
        h: Math.abs(to.y - from.y),
      }
    }

    /** @returns whether two axis-aligned boxes overlap. */
    function boxesOverlap(a, b) {
      return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y
    }

    /** @returns every element id whose bounds intersect the marquee rectangle. */
    function elementsInBox(elements, rect) {
      return elements
        .filter((element) => boxesOverlap(elementBounds(element), rect))
        .map((element) => element.id)
    }

    /** @returns distance from a point to a segment. */
    function distanceToSegment(px, py, x1, y1, x2, y2) {
      const dx = x2 - x1
      const dy = y2 - y1
      const lengthSquared = dx * dx + dy * dy
      const t = lengthSquared === 0 ? 0 : clamp(((px - x1) * dx + (py - y1) * dy) / lengthSquared, 0, 1)
      return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy))
    }

    /** @returns the topmost element under a scene point, or undefined. */
    function hitTest(elements, point, tolerance = HIT_TOLERANCE) {
      for (let index = elements.length - 1; index >= 0; index -= 1) {
        const el = elements[index]
        const reach = Math.max(tolerance, (el.strokeWidth ?? 0) / 2)
        if (el.kind === 'stroke') {
          if (el.points.length === 1) {
            const [x, y] = el.points[0]
            if (Math.hypot(point.x - x, point.y - y) <= reach) return el
            continue
          }
          for (let scan = 1; scan < el.points.length; scan += 1) {
            const [x1, y1] = el.points[scan - 1]
            const [x2, y2] = el.points[scan]
            if (distanceToSegment(point.x, point.y, x1, y1, x2, y2) <= reach) return el
          }
        } else if (el.kind === 'line' || el.kind === 'arrow') {
          if (distanceToSegment(point.x, point.y, el.x1, el.y1, el.x2, el.y2) <= reach) return el
        } else if (el.kind === 'rect') {
          if (point.x >= el.x - reach && point.x <= el.x + el.w + reach
            && point.y >= el.y - reach && point.y <= el.y + el.h + reach) return el
        } else if (el.kind === 'ellipse') {
          const nx = (point.x - el.cx) / Math.max(el.rx, 0.001)
          const ny = (point.y - el.cy) / Math.max(el.ry, 0.001)
          if (nx * nx + ny * ny <= 1.18) return el
        } else if (el.kind === 'text') {
          const bounds = elementBounds(el)
          if (point.x >= bounds.x - reach && point.x <= bounds.x + bounds.w + reach
            && point.y >= bounds.y - reach && point.y <= bounds.y + bounds.h + reach) return el
        }
      }
      return undefined
    }

    /** @returns a square/circle endpoint for Shift-constrained drags. */
    function constrainBox(x1, y1, x2, y2) {
      const dx = x2 - x1
      const dy = y2 - y1
      const size = Math.max(Math.abs(dx), Math.abs(dy))
      return {
        x2: x1 + (dx < 0 ? -size : size),
        y2: y1 + (dy < 0 ? -size : size),
      }
    }

    /** @returns a 45°-snapped line endpoint. */
    function constrainLine(x1, y1, x2, y2) {
      const dx = x2 - x1
      const dy = y2 - y1
      const length = Math.hypot(dx, dy)
      const angle = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4)
      return { x2: x1 + Math.cos(angle) * length, y2: y1 + Math.sin(angle) * length }
    }

    /** @returns the SVG points attribute for an arrow head. */
    function arrowHead(x1, y1, x2, y2, width) {
      const angle = Math.atan2(y2 - y1, x2 - x1)
      const length = Math.max(10, (width || 2) * 3.2)
      const wing = Math.PI / 7
      return [
        [x2, y2],
        [x2 - Math.cos(angle - wing) * length, y2 - Math.sin(angle - wing) * length],
        [x2 - Math.cos(angle + wing) * length, y2 - Math.sin(angle + wing) * length],
      ].map(([x, y]) => `${n(x)},${n(y)}`).join(' ')
    }

    /** @returns the SVG path data for a freehand stroke. */
    function pathData(points) {
      if (points.length === 0) return ''
      if (points.length === 1) {
        const [x, y] = points[0]
        return `M ${n(x)} ${n(y)} l 0.01 0`
      }
      return points.map(([x, y], index) => `${index === 0 ? 'M' : 'L'} ${n(x)} ${n(y)}`).join(' ')
    }

    /** @returns the rounded-rect radius shared by the screen and the export. */
    function rectRadius(el) {
      return Math.min(8, Math.min(el.w, el.h) / 6)
    }

    /** @returns a shape element from a drag start/end. */
    function makeShape(kind, start, end, shift, style, id) {
      let x2 = end.x
      let y2 = end.y
      if (shift) {
        const constrained = kind === 'line' || kind === 'arrow'
          ? constrainLine(start.x, start.y, x2, y2)
          : constrainBox(start.x, start.y, x2, y2)
        x2 = constrained.x2
        y2 = constrained.y2
      }
      if (kind === 'line' || kind === 'arrow') {
        return {
          id: id ?? nextElementId(), kind,
          x1: start.x, y1: start.y, x2, y2,
          stroke: style.stroke, fill: 'none', strokeWidth: style.strokeWidth,
        }
      }
      const x = Math.min(start.x, x2)
      const y = Math.min(start.y, y2)
      const w = Math.abs(x2 - start.x)
      const h = Math.abs(y2 - start.y)
      if (kind === 'rect') {
        return {
          id: id ?? nextElementId(), kind: 'rect', x, y, w, h,
          stroke: style.stroke, fill: style.fill, strokeWidth: style.strokeWidth,
        }
      }
      return {
        id: id ?? nextElementId(), kind: 'ellipse', cx: x + w / 2, cy: y + h / 2,
        rx: w / 2, ry: h / 2,
        stroke: style.stroke, fill: style.fill, strokeWidth: style.strokeWidth,
      }
    }

    /** @returns whether a pending draft is large enough to commit. */
    function meaningfulDraft(el) {
      if (el === null || el === undefined) return false
      if (el.kind === 'stroke') return el.points.length > 0
      if (el.kind === 'line' || el.kind === 'arrow') {
        return Math.hypot(el.x2 - el.x1, el.y2 - el.y1) >= SHAPE_MIN_SIZE
      }
      if (el.kind === 'rect') return el.w >= SHAPE_MIN_SIZE && el.h >= SHAPE_MIN_SIZE
      if (el.kind === 'ellipse') return el.rx * 2 >= SHAPE_MIN_SIZE && el.ry * 2 >= SHAPE_MIN_SIZE
      return false
    }

    /** @returns one React SVG node for a scene element. */
    function renderElement(el) {
      const key = el.id
      const pointerEvents = 'none'
      switch (el.kind) {
        case 'stroke':
          return h('path', {
            key, 'data-el': el.id, pointerEvents,
            d: pathData(el.points), fill: 'none', stroke: el.stroke,
            strokeWidth: el.strokeWidth, strokeLinecap: 'round', strokeLinejoin: 'round',
          })
        case 'line':
          return h('line', {
            key, 'data-el': el.id, pointerEvents,
            x1: el.x1, y1: el.y1, x2: el.x2, y2: el.y2,
            stroke: el.stroke, strokeWidth: el.strokeWidth, strokeLinecap: 'round',
          })
        case 'arrow':
          return h('g', { key, 'data-el': el.id, pointerEvents },
            h('line', {
              x1: el.x1, y1: el.y1, x2: el.x2, y2: el.y2,
              stroke: el.stroke, strokeWidth: el.strokeWidth, strokeLinecap: 'round',
            }),
            h('polygon', { points: arrowHead(el.x1, el.y1, el.x2, el.y2, el.strokeWidth), fill: el.stroke }))
        case 'rect':
          return h('rect', {
            key, 'data-el': el.id, pointerEvents,
            x: el.x, y: el.y, width: el.w, height: el.h, rx: rectRadius(el),
            fill: el.fill, stroke: el.stroke, strokeWidth: el.strokeWidth,
          })
        case 'ellipse':
          return h('ellipse', {
            key, 'data-el': el.id, pointerEvents,
            cx: el.cx, cy: el.cy, rx: el.rx, ry: el.ry,
            fill: el.fill, stroke: el.stroke, strokeWidth: el.strokeWidth,
          })
        case 'text':
          return h('text', {
            key, 'data-el': el.id, pointerEvents,
            x: el.x, y: el.y + el.size, fill: el.stroke,
            fontSize: el.size, fontFamily: FONT_FAMILY, xmlSpace: 'preserve',
          }, el.text)
        default:
          return null
      }
    }

    /** @returns the standalone SVG markup for a scene. */
    function serializeElement(el) {
      const stroke = escapeXml(safeColor(el.stroke))
      const width = n(clamp(finiteNumber(el.strokeWidth) ? el.strokeWidth : 4, 1, 32))
      switch (el.kind) {
        case 'stroke':
          return `<path d="${escapeXml(pathData(el.points))}" fill="none" stroke="${stroke}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"/>`
        case 'line':
          return `<line x1="${n(el.x1)}" y1="${n(el.y1)}" x2="${n(el.x2)}" y2="${n(el.y2)}" stroke="${stroke}" stroke-width="${width}" stroke-linecap="round"/>`
        case 'arrow':
          return `<line x1="${n(el.x1)}" y1="${n(el.y1)}" x2="${n(el.x2)}" y2="${n(el.y2)}" stroke="${stroke}" stroke-width="${width}" stroke-linecap="round"/>`
            + `<polygon points="${escapeXml(arrowHead(el.x1, el.y1, el.x2, el.y2, el.strokeWidth))}" fill="${stroke}"/>`
        case 'rect':
          return `<rect x="${n(el.x)}" y="${n(el.y)}" width="${n(el.w)}" height="${n(el.h)}" rx="${n(rectRadius(el))}" fill="${escapeXml(safeFill(el.fill))}" stroke="${stroke}" stroke-width="${width}"/>`
        case 'ellipse':
          return `<ellipse cx="${n(el.cx)}" cy="${n(el.cy)}" rx="${n(el.rx)}" ry="${n(el.ry)}" fill="${escapeXml(safeFill(el.fill))}" stroke="${stroke}" stroke-width="${width}"/>`
        case 'text':
          return `<text x="${n(el.x)}" y="${n(el.y + el.size)}" font-family="${FONT_FAMILY}" font-size="${n(el.size)}" fill="${stroke}" xml:space="preserve">${escapeXml(el.text)}</text>`
        default:
          return ''
      }
    }

    /** @returns self-contained SVG markup with a white paper background. */
    function serializeScene(elements) {
      return `<svg xmlns="http://www.w3.org/2000/svg" width="${CANVAS_W}" height="${CANVAS_H}" viewBox="0 0 ${CANVAS_W} ${CANVAS_H}">`
        + `<rect width="${CANVAS_W}" height="${CANVAS_H}" fill="#ffffff"/>`
        + elements.map(serializeElement).join('')
        + '</svg>'
    }

    /** @returns a cleaned element, or null when the stored value is unusable. */
    function sanitizeElement(raw) {
      if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return null
      const id = typeof raw.id === 'string' && raw.id.length > 0 && raw.id.length <= 80
        ? raw.id
        : nextElementId()
      const stroke = safeColor(raw.stroke)
      const strokeWidth = clamp(finiteNumber(raw.strokeWidth) ? raw.strokeWidth : 4, 1, 32)
      const fill = safeFill(raw.fill)
      switch (raw.kind) {
        case 'stroke': {
          if (!Array.isArray(raw.points) || raw.points.length === 0) return null
          const points = []
          for (const point of raw.points.slice(0, MAX_POINTS)) {
            if (!Array.isArray(point) || point.length < 2 || !finiteNumber(point[0]) || !finiteNumber(point[1])) continue
            points.push([n(clamp(point[0], -10000, 10000)), n(clamp(point[1], -10000, 10000))])
          }
          if (points.length === 0) return null
          return { id, kind: 'stroke', points, stroke, fill: 'none', strokeWidth }
        }
        case 'line':
        case 'arrow':
          if (![raw.x1, raw.y1, raw.x2, raw.y2].every(finiteNumber)) return null
          return {
            id, kind: raw.kind,
            x1: n(raw.x1), y1: n(raw.y1), x2: n(raw.x2), y2: n(raw.y2),
            stroke, fill: 'none', strokeWidth,
          }
        case 'rect': {
          if (!finiteNumber(raw.x) || !finiteNumber(raw.y) || !finiteNumber(raw.w) || !finiteNumber(raw.h)) return null
          const w = Math.abs(raw.w)
          const h = Math.abs(raw.h)
          if (w < 0.5 || h < 0.5) return null
          return { id, kind: 'rect', x: n(raw.x), y: n(raw.y), w: n(w), h: n(h), stroke, fill, strokeWidth }
        }
        case 'ellipse': {
          if (!finiteNumber(raw.cx) || !finiteNumber(raw.cy) || !finiteNumber(raw.rx) || !finiteNumber(raw.ry)) return null
          const rx = Math.abs(raw.rx)
          const ry = Math.abs(raw.ry)
          if (rx < 0.25 || ry < 0.25) return null
          return { id, kind: 'ellipse', cx: n(raw.cx), cy: n(raw.cy), rx: n(rx), ry: n(ry), stroke, fill, strokeWidth }
        }
        case 'text': {
          if (!finiteNumber(raw.x) || !finiteNumber(raw.y)) return null
          const text = typeof raw.text === 'string' ? raw.text.slice(0, MAX_TEXT) : ''
          if (text.trim() === '') return null
          const size = clamp(finiteNumber(raw.size) ? raw.size : 30, 8, 200)
          return { id, kind: 'text', x: n(raw.x), y: n(raw.y), text, size: n(size), stroke, fill: 'none', strokeWidth: 0 }
        }
        default:
          return null
      }
    }

    /** @returns a sanitized scene array; never throws. */
    function sanitizeScene(input) {
      if (!Array.isArray(input)) return []
      const elements = []
      for (const raw of input.slice(0, MAX_ELEMENTS)) {
        const element = sanitizeElement(raw)
        if (element !== null) elements.push(element)
      }
      return elements
    }

    // ── history and persistence ───────────────────────────────────────────────

    /** @returns a new past stack with one bounded snapshot added. */
    function pushPast(past, before) {
      return [...past, before].slice(-MAX_HISTORY)
    }

    /** @returns the previous snapshot, or null when history is empty. */
    function undoScene(elements, past, future) {
      if (past.length === 0) return null
      return {
        elements: past[past.length - 1],
        past: past.slice(0, -1),
        future: [elements, ...future].slice(0, MAX_HISTORY),
      }
    }

    /** @returns the next snapshot, or null when redo is empty. */
    function redoScene(elements, past, future) {
      if (future.length === 0) return null
      return {
        elements: future[0],
        past: pushPast(past, elements),
        future: future.slice(1),
      }
    }

    /** @returns the localStorage key for a session. */
    function storageKey(sessionId) {
      return `${STORAGE_PREFIX}${String(sessionId)}`
    }

    /** @returns stored, sanitized elements, or an empty scene. */
    function readStoredElements(sessionId) {
      try {
        const raw = window.localStorage.getItem(storageKey(sessionId))
        if (raw === null) return []
        const parsed = JSON.parse(raw)
        if (parsed === null || typeof parsed !== 'object' || parsed.v !== 1) return []
        return sanitizeScene(parsed.elements)
      } catch {
        return []
      }
    }

    /** Write one session's scene, ignoring quota and privacy-mode failures. */
    function writeStoredElements(sessionId, elements) {
      try {
        const body = JSON.stringify({ v: 1, elements })
        if (body.length > STORAGE_MAX_CHARS) return
        window.localStorage.setItem(storageKey(sessionId), body)
      } catch {
        // Storage may be disabled or full; the in-memory scene stays usable.
      }
    }

    /** Per-session scene cache; recent sessions survive closing the tab. */
    const sceneCache = new Map()

    /** @returns the cached or stored scene for a session. */
    function loadScene(sessionId) {
      const key = String(sessionId)
      const cached = sceneCache.get(key)
      if (cached !== undefined) {
        sceneCache.delete(key)
        sceneCache.set(key, cached)
        return cached
      }
      const scene = { elements: readStoredElements(key), past: [], future: [] }
      sceneCache.set(key, scene)
      while (sceneCache.size > SCENE_SESSION_LIMIT) {
        const oldest = sceneCache.keys().next().value
        if (oldest === undefined) break
        sceneCache.delete(oldest)
      }
      return scene
    }

    /** Remember one session's latest scene. */
    function cacheScene(sessionId, scene) {
      const key = String(sessionId)
      sceneCache.delete(key)
      sceneCache.set(key, scene)
      while (sceneCache.size > SCENE_SESSION_LIMIT) {
        const oldest = sceneCache.keys().next().value
        if (oldest === undefined) break
        sceneCache.delete(oldest)
      }
    }

    // ── coordinates and export ────────────────────────────────────────────────

    /** @returns a point transformed by a 2D matrix. */
    function applyMatrix(matrix, x, y) {
      return { x: matrix.a * x + matrix.c * y + matrix.e, y: matrix.b * x + matrix.d * y + matrix.f }
    }

    /** @returns a point transformed by the inverse of a 2D matrix, or null. */
    function applyInverseMatrix(matrix, x, y) {
      if (matrix === null || matrix === undefined) return null
      const determinant = matrix.a * matrix.d - matrix.b * matrix.c
      if (determinant === 0) return null
      const dx = x - matrix.e
      const dy = y - matrix.f
      return {
        x: (matrix.d * dx - matrix.c * dy) / determinant,
        y: (-matrix.b * dx + matrix.a * dy) / determinant,
      }
    }

    /** @returns scene coordinates for a pointer event, or null outside the paper. */
    function scenePoint(svg, event) {
      if (svg === null) return null
      let ctm
      try { ctm = svg.getScreenCTM() } catch { return null }
      if (ctm === null) return null
      const point = applyInverseMatrix(ctm, event.clientX, event.clientY)
      if (point === null || !Number.isFinite(point.x) || !Number.isFinite(point.y)) return null
      if (point.x < 0 || point.y < 0 || point.x > CANVAS_W || point.y > CANVAS_H) return null
      return { x: clamp(point.x, 0, CANVAS_W), y: clamp(point.y, 0, CANVAS_H) }
    }

    /** @returns the on-screen box and scale of a scene point, or null. */
    function editorGeometry(svg, board, x, y, size) {
      if (svg === null || board === null) return null
      let ctm
      try { ctm = svg.getScreenCTM() } catch { return null }
      if (ctm === null) return null
      const screen = applyMatrix(ctm, x, y)
      const rect = board.getBoundingClientRect()
      const scale = Math.max(0.1, Math.hypot(ctm.a, ctm.b))
      const fontSize = size * scale
      const height = Math.max(26, fontSize * 1.5)
      return {
        left: clamp(screen.x - rect.left, 4, Math.max(4, rect.width - 40)),
        top: clamp(screen.y - rect.top, 4, Math.max(4, rect.height - height - 4)),
        scale,
        boardWidth: rect.width,
      }
    }

    /** @returns an Error carrying a stable code the UI can localize. */
    function codedError(code) {
      const error = new Error(code)
      error.code = code
      return error
    }

    /** Bound an asynchronous browser operation so the panel can never hang busy. */
    function withTimeout(promise, ms, code) {
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => { reject(codedError(code)) }, ms)
        promise.then(
          (value) => { clearTimeout(timer); resolve(value) },
          (error) => { clearTimeout(timer); reject(error) },
        )
      })
    }

    /** Rasterize one SVG document at a scale. @returns a PNG Blob. */
    function rasterizeSvg(svgText, scale) {
      return new Promise((resolve, reject) => {
        const url = URL.createObjectURL(new Blob([svgText], { type: 'image/svg+xml;charset=utf-8' }))
        const image = new Image()
        let settled = false
        const finish = (callback, value) => {
          if (settled) return
          settled = true
          URL.revokeObjectURL(url)
          callback(value)
        }
        image.onload = () => {
          try {
            const canvas = document.createElement('canvas')
            canvas.width = Math.round(CANVAS_W * scale)
            canvas.height = Math.round(CANVAS_H * scale)
            const context = canvas.getContext('2d')
            if (context === null) throw codedError('canvas')
            context.fillStyle = '#ffffff'
            context.fillRect(0, 0, canvas.width, canvas.height)
            context.drawImage(image, 0, 0, canvas.width, canvas.height)
            canvas.toBlob((blob) => {
              if (blob === null) finish(reject, codedError('encode'))
              else finish(resolve, blob)
            }, 'image/png')
          } catch (error) {
            finish(reject, error)
          }
        }
        image.onerror = () => finish(reject, codedError('decode'))
        image.src = url
      })
    }

    /** @returns a 2× PNG of the scene, falling back to 1× when oversized. */
    async function sceneToPngBlob(elements) {
      const svg = serializeScene(elements)
      const blob = await withTimeout(rasterizeSvg(svg, EXPORT_SCALE), EXPORT_TIMEOUT_MS, 'export')
      if (blob.size <= MAX_PNG_BYTES) return blob
      const fallback = await withTimeout(rasterizeSvg(svg, FALLBACK_SCALE), EXPORT_TIMEOUT_MS, 'export')
      if (fallback.size > MAX_PNG_BYTES) throw codedError('export')
      return fallback
    }

    /** @returns a filesystem-safe PNG name with a local timestamp. */
    function attachmentFileName(date, mode = 'drawing') {
      const value = date instanceof Date ? date : new Date()
      const pad = (part) => String(part).padStart(2, '0')
      const prefix = mode === 'drawio' || mode === 'excalidraw' ? mode : 'drawing'
      return `dsh-${prefix}-${value.getFullYear()}${pad(value.getMonth() + 1)}${pad(value.getDate())}`
        + `-${pad(value.getHours())}${pad(value.getMinutes())}${pad(value.getSeconds())}.png`
    }

    /** Resolve the current session's composer and attachment face, or null. */
    function resolveComposer(ctx, sessionId) {
      try {
        const scope = ctx.sessions?.scope?.(sessionId)
        if (scope === undefined || scope === null) return null
        const conversation = scope.get('conversation')
        if (conversation === undefined || conversation === null
          || typeof conversation.createDrafts !== 'function') return null
        const input = typeof conversation.input?.for === 'function' ? conversation.input.for(scope) : null
        if (input === null || typeof input.addAttachments !== 'function') return null
        return { scope, conversation, input }
      } catch {
        return null
      }
    }

    /** @returns whether this Session uploads images in the background. */
    function isOrdinarySession(ctx, sessionId) {
      try {
        const binding = ctx.sessions?.binding?.(sessionId)
        const snapshot = binding?.session?.getSnapshot?.()
        return snapshot === undefined || snapshot === null || snapshot.subagent === null
      } catch {
        return true
      }
    }

    /**
     * Add one PNG to the current composer draft. The caller owns its busy and
     * status UI; every mode uses this same attachment contract.
     * @throws an Error with a stable `code` the caller can localize.
     */
    async function attachPngBlob(ctx, sessionId, blob, mode = 'drawing') {
      const composer = resolveComposer(ctx, sessionId)
      if (composer === null) throw codedError('session')
      const phase = composer.input.state?.getSnapshot?.()?.phase
      if (phase === 'adjudicating' || phase === 'submitting' || phase === 'sending') {
        throw codedError('busy')
      }
      const file = new File([blob], attachmentFileName(new Date(), mode), { type: 'image/png' })
      const drafts = composer.conversation.createDrafts(
        sessionId, [file], isOrdinarySession(ctx, sessionId),
      )
      const ids = drafts.map((draftFile) => draftFile.id)
      let accepted = false
      try {
        accepted = composer.input.addAttachments(ids)
      } catch (error) {
        try { composer.conversation.releaseDraftAttachments?.(drafts) } catch { /* best effort */ }
        throw error
      }
      if (!accepted) {
        try { composer.conversation.releaseDraftAttachments?.(drafts) } catch { /* best effort */ }
        throw codedError('busy')
      }
    }

    // ── local editor documents ────────────────────────────────────────────────

    let documentDbPromise = null

    /** Open (once) the IndexedDB database that holds the larger editor scenes. */
    function openDocumentDb() {
      if (documentDbPromise !== null) return documentDbPromise
      documentDbPromise = new Promise((resolve, reject) => {
        if (typeof indexedDB === 'undefined') {
          reject(codedError('storage'))
          return
        }
        let request
        try {
          request = indexedDB.open(DOCUMENT_DB_NAME, DOCUMENT_VERSION)
        } catch {
          reject(codedError('storage'))
          return
        }
        request.onupgradeneeded = () => {
          const db = request.result
          if (!db.objectStoreNames.contains(DOCUMENT_STORE_NAME)) {
            db.createObjectStore(DOCUMENT_STORE_NAME)
          }
        }
        request.onsuccess = () => {
          const db = request.result
          db.onversionchange = () => {
            db.close()
            documentDbPromise = null
          }
          resolve(db)
        }
        request.onerror = () => { reject(codedError('storage')) }
        request.onblocked = () => { reject(codedError('storage')) }
      }).catch((error) => {
        documentDbPromise = null
        throw error
      })
      return documentDbPromise
    }

    function documentKey(sessionId, mode) {
      return [String(sessionId), String(mode)]
    }

    /** @returns the stored document string, or null when there is none. */
    async function readEditorDocument(sessionId, mode) {
      const db = await openDocumentDb()
      return await new Promise((resolve, reject) => {
        let transaction
        try {
          transaction = db.transaction(DOCUMENT_STORE_NAME, 'readonly')
        } catch {
          reject(codedError('storage'))
          return
        }
        const request = transaction.objectStore(DOCUMENT_STORE_NAME).get(documentKey(sessionId, mode))
        request.onsuccess = () => {
          const record = request.result
          if (record === undefined) {
            resolve(null)
            return
          }
          if (record === null || typeof record !== 'object' || record.v !== 1
            || typeof record.data !== 'string') {
            reject(codedError('corrupt'))
            return
          }
          resolve(record.data)
        }
        request.onerror = () => { reject(codedError('storage')) }
        transaction.onabort = () => { reject(codedError('storage')) }
      })
    }

    /** Store one document. The transaction is atomic, so a failed write keeps the old value. */
    async function writeEditorDocument(sessionId, mode, data) {
      const db = await openDocumentDb()
      await new Promise((resolve, reject) => {
        let transaction
        try {
          transaction = db.transaction(DOCUMENT_STORE_NAME, 'readwrite')
        } catch {
          reject(codedError('storage'))
          return
        }
        transaction.objectStore(DOCUMENT_STORE_NAME).put({
          v: 1, data, updatedAt: Date.now(),
        }, documentKey(sessionId, mode))
        transaction.oncomplete = () => { resolve() }
        transaction.onerror = () => { reject(codedError('storage')) }
        transaction.onabort = () => { reject(codedError('storage')) }
      })
    }

    /** @returns a loopback draw.io base URL from the Host, or null if it is unsafe. */
    function checkedDrawioBaseUrl(value) {
      if (typeof value !== 'string') return null
      try {
        const url = new URL(value)
        if (url.protocol !== 'http:' || url.username !== '' || url.password !== '') return null
        if (url.hostname !== '127.0.0.1' && url.hostname !== 'localhost') return null
        if (url.pathname !== '/' || url.search !== '' || url.hash !== '') return null
        return url.href
      } catch {
        return null
      }
    }

    /**
     * Whether this page can reach the Host's loopback draw.io server. The
     * Desktop shell uses its own scheme; the Web UI must be opened locally.
     */
    function isLocalUiAddress(href) {
      try {
        const url = new URL(href)
        if (url.protocol === 'dsh-app:') return true
        return url.hostname === '127.0.0.1' || url.hostname === 'localhost'
          || url.hostname === '::1' || url.hostname === '[::1]'
      } catch {
        return false
      }
    }

    /** Ask the Host for the lazy local draw.io origin. */
    async function fetchDrawioBaseUrl() {
      if (!isLocalUiAddress(window.location.href)) throw codedError('remote')
      const response = await fetch(new URL(DRAWIO_CONFIG_ROUTE, window.location.href), {
        credentials: 'same-origin',
        headers: { accept: 'application/json' },
      })
      if (!response.ok) throw codedError('drawio')
      const body = await response.json().catch(() => null)
      const baseUrl = body !== null && typeof body === 'object' && body.ok === true
        ? checkedDrawioBaseUrl(body.baseUrl)
        : null
      if (baseUrl === null) throw codedError('drawio')
      return baseUrl
    }

    /** @returns whether a draw.io XML document contains at least one vertex or edge. */
    function drawioHasContent(xml) {
      if (typeof xml !== 'string' || xml.trim() === '') return false
      if (!xml.includes('<mxCell')) return true
      for (const match of xml.matchAll(/<mxCell\b[^>]*>/g)) {
        if (/\b(?:vertex|edge)="1"/.test(match[0])) return true
      }
      return false
    }

    /** @returns a PNG Blob for a base64 or URL-encoded image/png data URI, or null. */
    function dataUriToPngBlob(uri) {
      if (typeof uri !== 'string') return null
      const match = /^data:image\/png(;[^,]*)?,([\s\S]*)$/i.exec(uri)
      if (match === null) return null
      try {
        const binary = match[1] !== undefined && /;base64/i.test(match[1])
        const bytes = binary
          ? Uint8Array.from(atob(match[2]), (char) => char.charCodeAt(0))
          : new TextEncoder().encode(decodeURIComponent(match[2]))
        return new Blob([bytes], { type: 'image/png' })
      } catch {
        return null
      }
    }

    /** @returns the pixel dimensions of a PNG Blob, or null when the browser cannot read it. */
    async function pngBlobDimensions(blob) {
      try {
        if (typeof createImageBitmap === 'function') {
          const bitmap = await createImageBitmap(blob)
          const size = { width: bitmap.width, height: bitmap.height }
          try { bitmap.close?.() } catch { /* optional */ }
          return size
        }
        if (typeof Image === 'function') {
          const url = URL.createObjectURL(blob)
          return await new Promise((resolve) => {
            const image = new Image()
            image.onload = () => {
              resolve({ width: image.naturalWidth, height: image.naturalHeight })
              URL.revokeObjectURL(url)
            }
            image.onerror = () => {
              resolve(null)
              URL.revokeObjectURL(url)
            }
            image.src = url
          })
        }
      } catch {
        return null
      }
      return null
    }

    /** Validate and normalize one persisted Excalidraw file. */
    function readExcalidrawDocument(text) {
      let parsed
      try {
        parsed = JSON.parse(text)
      } catch {
        throw codedError('corrupt')
      }
      if (parsed === null || typeof parsed !== 'object' || !Array.isArray(parsed.elements)) {
        throw codedError('corrupt')
      }
      const appState = parsed.appState !== null && typeof parsed.appState === 'object'
        ? { ...parsed.appState }
        : {}
      appState.viewBackgroundColor = '#ffffff'
      appState.showWelcomeScreen = false
      appState.theme = 'light'
      return {
        type: 'excalidraw',
        version: 2,
        source: 'dsh-drawing',
        elements: parsed.elements,
        appState,
        files: parsed.files !== null && typeof parsed.files === 'object' ? parsed.files : {},
        scrollToContent: parsed.elements.some((element) => element !== null
          && typeof element === 'object' && element.isDeleted !== true),
      }
    }

    /** @returns localized copy for one attachment failure. */
    function attachErrorMessage(error, t) {
      const code = typeof error?.code === 'string'
        ? error.code
        : (typeof error?.message === 'string' ? error.message : '')
      if (code === 'session') return t('status.session')
      if (code === 'busy') return t('status.busy')
      if (code === 'decode') return t('status.decode')
      if (code === 'canvas') return t('status.canvas')
      if (code === 'encode') return t('status.encode')
      if (code === 'export') return t('status.export')
      if (code === 'empty') return t('editor.empty')
      return t('status.generic')
    }

    // ── shared editor chrome ──────────────────────────────────────────────────

    /**
     * One mode's attach action: export a PNG, add one draft attachment, and
     * keep transient status local to that mode.
     */
    function usePngAttach({ appCtx, sessionId, mode, t, exportPng }) {
      const [busy, setBusy] = useState(false)
      const [status, setStatus] = useState(null)
      const busyRef = useRef(false)
      const mountedRef = useRef(true)
      const exportRef = useRef(exportPng)
      exportRef.current = exportPng

      useEffect(() => {
        mountedRef.current = true
        return () => { mountedRef.current = false }
      }, [])

      useEffect(() => {
        if (status === null) return undefined
        const timer = setTimeout(() => { setStatus(null) }, status.kind === 'error' ? 6000 : 3000)
        return () => { clearTimeout(timer) }
      }, [status])

      async function add() {
        if (busyRef.current) return
        busyRef.current = true
        setBusy(true)
        setStatus(null)
        try {
          const blob = await exportRef.current()
          if (!(blob instanceof Blob) || blob.size === 0) throw codedError('export')
          await attachPngBlob(appCtx, sessionId, blob, mode)
          if (mountedRef.current) setStatus({ kind: 'info', text: t('status.added') })
        } catch (error) {
          if (mountedRef.current) setStatus({ kind: 'error', text: attachErrorMessage(error, t) })
        } finally {
          busyRef.current = false
          if (mountedRef.current) setBusy(false)
        }
      }

      return { busy, status, add, setStatus }
    }

    /** Loading or recoverable-error view shared by the lazy editors. */
    function EditorState({ kind, text, actionLabel, onAction }) {
      return h('div', {
        className: 'dshdw-editorState',
        role: kind === 'error' ? 'alert' : 'status',
        'data-kind': kind,
      },
      kind === 'loading' ? h('span', { className: 'dshdw-spinner', 'aria-hidden': true }) : null,
      h('p', { className: 'dshdw-editorStateText' }, text),
      actionLabel === undefined ? null : h('button', {
        type: 'button',
        className: 'dshdw-btn',
        onClick: onAction,
      }, actionLabel))
    }

    /** Bottom bar for the two local editors; the sketch keeps its own footer. */
    function EditorFooter({ t, busy, canAttach, onAttach, status, warning, hint, disabledHint }) {
      const text = status !== null
        ? status.text
        : warning
          ? t('editor.storageFailed')
          : hint
      const kind = status !== null ? status.kind : warning ? 'error' : 'hint'
      const attachTitle = busy
        ? t('action.attaching')
        : !canAttach && disabledHint !== undefined
          ? disabledHint
          : t('action.attach')
      return h('footer', { className: 'dshdw-footer' },
        h('span', {
          className: 'dshdw-editorStatus',
          role: 'status',
          'aria-live': 'polite',
          'data-kind': kind,
        }, text),
        h('div', { className: 'dshdw-footerActions' },
          h('button', {
            type: 'button',
            className: 'dshdw-btn dshdw-primary',
            disabled: !canAttach || busy,
            title: attachTitle,
            onClick: () => { void onAttach() },
          }, busy ? t('action.attaching') : t('action.attach'))))
    }

    /** Keep one editor's render failure inside its tab. */
    class EditorErrorBoundary extends React.Component {
      constructor(props) {
        super(props)
        this.state = { failed: false }
      }

      static getDerivedStateFromError() {
        return { failed: true }
      }

      componentDidCatch(error) {
        try { console.error('dsh-drawing: editor failed', error) } catch { /* log is optional */ }
      }

      render() {
        if (!this.state.failed) return this.props.children
        return h(EditorState, {
          kind: 'error',
          text: this.props.t('editor.renderFailed'),
          actionLabel: this.props.t('editor.retry'),
          onAction: this.props.onRetry,
        })
      }
    }

    // ── page entry ────────────────────────────────────────────────────────────

    /** Set while an open should move the keyboard into the canvas once it renders. */
    let canvasFocusPending = false

    /**
     * Find the board the new page landed in: the one inside the focused pane,
     * else the first board that is really on screen.
     * @returns the board element, or null when nothing is visible yet.
     */
    function visibleBoard() {
      const active = document.activeElement
      if (active instanceof Element) {
        const scoped = active.querySelector('[data-dsh-drawing-board]')
        if (scoped !== null && boardOnScreen(scoped)) return scoped
      }
      for (const board of document.querySelectorAll('[data-dsh-drawing-board]')) {
        if (boardOnScreen(board)) return board
      }
      return null
    }

    /** @returns whether a board is laid out and not inside an inactive canvas tab. */
    function boardOnScreen(board) {
      const rect = board.getBoundingClientRect()
      if (rect.width < 2 || rect.height < 2 || rect.right <= 0 || rect.left >= window.innerWidth) return false
      try {
        const style = window.getComputedStyle(board)
        if (style.display === 'none' || style.visibility === 'hidden' || style.visibility === 'collapse') return false
      } catch {
        return true
      }
      return true
    }

    /**
     * Move the keyboard into the canvas after an open. The Body's own effect
     * retries once when the page mounted a beat later than the open returned.
     */
    function focusCanvasSoon() {
      canvasFocusPending = true
      if (typeof requestAnimationFrame !== 'function') return
      requestAnimationFrame(() => {
        const board = visibleBoard()
        if (board === null) return
        canvasFocusPending = false
        board.focus({ preventScroll: true })
      })
    }

    /**
     * Open the drawing page in the right Sidebar. The tab of an already open
     * page is focused instead, so a repeated command never stacks pages.
     * @param ctx - client context carrying the navigation controller.
     * @param sessionId - the invoking session, used only to report a failure.
     * @param t - namespace-bound translator for the failure copy.
     */
    function openDrawing(ctx, sessionId, t) {
      try {
        ctx.sidebarRight.openTab(TAB_KIND)
      } catch (error) {
        // No on-screen Session, or a surface that is not drawing yet: there is
        // no tab to open, so tell the composer instead of failing silently.
        console.error('dsh-drawing: could not open the drawing tab', error)
        try {
          resolveComposer(ctx, sessionId)?.input?.notify?.('error', t('status.openFailed'))
        } catch { /* the composer is gone too; nothing left to tell */ }
        return
      }
      focusCanvasSoon()
    }

    // ── glyphs ────────────────────────────────────────────────────────────────

    const GLYPHS = {
      select: { d: ['M3.2 2.2l9.2 6.1-4.1.7-2.1 3.8z'], fill: true },
      pen: { d: ['M10.6 2.6l2.8 2.8L5.4 13H2.6V10.2z', 'M9.2 4l2.8 2.8'] },
      line: { d: ['M3 13L13 3'] },
      arrow: { d: ['M3 13L13 3', 'M7.6 3H13v5.4'] },
      rect: { d: ['M3 3.5h10v9H3z'] },
      ellipse: { d: ['M8 3.4c2.8 0 5 2.1 5 4.6s-2.2 4.6-5 4.6S3 10.5 3 8s2.2-4.6 5-4.6z'] },
      text: { d: ['M3 3.5h10', 'M8 3.5V13'] },
      eraser: { d: ['M6.2 13H3l7-7 3 3-3.8 4z', 'M7.6 4.4l3 3'] },
      undo: { d: ['M6 4L3 7l3 3', 'M3 7h6.2a3.8 3.8 0 013.8 3.8'] },
      redo: { d: ['M10 4l3 3-3 3', 'M13 7H6.8A3.8 3.8 0 003 10.8'] },
      trash: { d: ['M3 5h10', 'M6.2 5V3.2h3.6V5', 'M4.8 5l.7 8h5l.7-8'] },
      clear: { d: ['M8 2.2a5.8 5.8 0 100 11.6A5.8 5.8 0 008 2.2z', 'M4 12L12 4'] },
      close: { d: ['M4 4l8 8', 'M12 4l-8 8'] },
    }

    /** One small inline glyph; inherits `currentColor`. */
    function Glyph({ name, size = 16 }) {
      const glyph = GLYPHS[name]
      if (glyph === undefined) return null
      return h('svg', {
        width: size, height: size, viewBox: '0 0 16 16', 'aria-hidden': true,
        fill: glyph.fill ? 'currentColor' : 'none',
        stroke: glyph.fill ? 'none' : 'currentColor',
        strokeWidth: 1.6, strokeLinecap: 'round', strokeLinejoin: 'round',
      }, glyph.d.map((d, index) => h('path', { key: index, d })))
    }

    /** @returns the menu-row glyph for the command. */
    function DrawGlyph({ size = 16 }) {
      return h('svg', {
        width: size, height: size, viewBox: '0 0 16 16', 'aria-hidden': true,
        fill: 'none', stroke: 'currentColor', strokeWidth: 1.5,
        strokeLinecap: 'round', strokeLinejoin: 'round',
      },
      h('path', { d: 'M2.6 13.4l1-3.4 6.8-6.8a2 2 0 012.8 2.8l-6.8 6.8-3.8.6z' }),
      h('path', { d: 'M8.8 4.2l3 3' }))
    }

    /** @returns one tool button. */
    function ToolButton({ id, active, onSelect, t }) {
      const shortcut = TOOL_SHORTCUTS[id]
      return h('button', {
        type: 'button', className: 'dshdw-tool', 'aria-pressed': active,
        'aria-label': `${t(`tool.${id}`)} (${shortcut})`,
        title: `${t(`tool.${id}`)} (${shortcut})`,
        onClick: () => { onSelect(id) },
      }, h(Glyph, { name: id }),
      h('span', { className: 'dshdw-toolLabel' },
        h('span', null, t(`tool.${id}`)),
        h('span', { className: 'dshdw-toolKey' }, shortcut)))
    }

    /** @returns one stroke-width button. */
    function WidthButton({ value, active, onSelect, t }) {
      const label = value <= 2 ? t('width.thin') : value <= 4 ? t('width.medium') : t('width.thick')
      return h('button', {
        type: 'button', className: 'dshdw-width', 'aria-pressed': active,
        'aria-label': `${t('width.label')}: ${label} ([ / ])`,
        title: `${t('width.label')}: ${label} ([ / ])`,
        onClick: () => { onSelect(value) },
      }, h('span', { className: 'dshdw-widthMark', style: { height: `${value}px` } }),
      h('span', { className: 'dshdw-widthNum' }, String(value)))
    }

    /** @returns one palette color button with its numeric shortcut. */
    function Swatch({ color, index, active, onSelect }) {
      return h('div', { className: 'dshdw-swatchItem' },
        h('button', {
          type: 'button', className: 'dshdw-swatch', style: { background: color },
          'aria-label': `${color} (${index + 1})`, 'aria-pressed': active,
          title: `${color} (${index + 1})`,
          onClick: () => { onSelect(color) },
        }),
        h('span', { className: 'dshdw-swatchKey' }, String(index + 1)))
    }

    /** @returns one compact history/action button with its shortcut under the icon. */
    function IconButton({ name, label, keyLabel, disabled, onClick, pressed }) {
      return h('button', {
        type: 'button', className: 'dshdw-iconBtn', 'aria-label': label, title: label,
        disabled, 'aria-pressed': pressed === undefined ? undefined : pressed,
        onClick,
      }, h(Glyph, { name }),
      keyLabel === undefined ? null : h('span', { className: 'dshdw-actionKey' }, keyLabel))
    }

    // ── drawing panel ─────────────────────────────────────────────────────────

    /**
     * The drawing surface and its chrome, rendered as a right-Sidebar page.
     * Mounted once per open tab and kept through hiding and Session switches.
     * @param props - session identity, plugin context, and translator.
     */
    function DrawingPanel({ sessionId, appCtx, t }) {
      const [scene] = useState(() => loadScene(sessionId))
      const [elements, setElementsState] = useState(scene.elements)
      const [past, setPastState] = useState(scene.past)
      const [future, setFutureState] = useState(scene.future)
      const [selectedIds, setSelectedIds] = useState([])
      const [marquee, setMarquee] = useState(null)
      const [tool, setToolState] = useState(preferences.tool)
      const [stroke, setStrokeState] = useState(preferences.stroke)
      const [fill, setFillState] = useState(preferences.fill)
      const [fillOn, setFillOnState] = useState(preferences.fillOn)
      const [strokeWidth, setStrokeWidthState] = useState(preferences.strokeWidth)
      const [textSize, setTextSizeState] = useState(preferences.textSize)
      const [draft, setDraftState] = useState(null)
      const [editing, setEditingState] = useState(null)
      const [status, setStatus] = useState(null)
      const [busy, setBusy] = useState(false)
      const [clearArmed, setClearArmed] = useState(false)
      const [helpOpen, setHelpOpen] = useState(false)

      const boardRef = useRef(null)
      const svgRef = useRef(null)
      const textInputRef = useRef(null)
      const strokeColorRef = useRef(null)
      const fillColorRef = useRef(null)
      const elementsRef = useRef(elements)
      const pastRef = useRef(past)
      const futureRef = useRef(future)
      const draftRef = useRef(null)
      const draftStartRef = useRef(null)
      const dragRef = useRef(null)
      const editingRef = useRef(null)
      const mountedRef = useRef(true)
      const attachBusyRef = useRef(false)
      const editingKey = editing === null ? null : editing.key

      useEffect(() => {
        mountedRef.current = true
        return () => { mountedRef.current = false }
      }, [])

      /** Replace the canvas and optionally push one undo snapshot. */
      function setElements(next, history, before) {
        if (history) {
          const nextPast = pushPast(pastRef.current, before ?? elementsRef.current)
          const clearFuture = []
          pastRef.current = nextPast
          futureRef.current = clearFuture
          setPastState(nextPast)
          setFutureState(clearFuture)
        }
        elementsRef.current = next
        setElementsState(next)
        cacheScene(sessionId, { elements: next, past: pastRef.current, future: futureRef.current })
      }

      /** Commit one undoable change. */
      function commitElements(next) {
        setElements(next, true)
      }

      /** Update during a drag without adding history. */
      function liveElements(next) {
        elementsRef.current = next
        setElementsState(next)
      }

      /** Persist on a short debounce; unmount flushes synchronously. */
      useEffect(() => {
        const timer = setTimeout(() => { writeStoredElements(sessionId, elements) }, 250)
        return () => { clearTimeout(timer) }
      }, [elements, sessionId])

      /** Flush the scene when the tab closes. */
      useEffect(() => () => {
        cacheScene(sessionId, { elements: elementsRef.current, past: pastRef.current, future: futureRef.current })
        writeStoredElements(sessionId, elementsRef.current)
      }, [sessionId])

      /**
       * Take the keyboard only for a page this page's own open produced, and
       * only when it is really on screen: a restored layout mounts bodies for a
       * collapsed panel and for background Sessions, and those must not focus.
       */
      useEffect(() => {
        if (!canvasFocusPending) return undefined
        const frame = requestAnimationFrame(() => {
          if (!canvasFocusPending) return
          const board = visibleBoard()
          if (board === null) return
          canvasFocusPending = false
          board.focus({ preventScroll: true })
        })
        return () => { cancelAnimationFrame(frame) }
      }, [])

      /** Focus/select the text editor each time one opens. */
      useEffect(() => {
        if (editingKey === null) return
        const frame = requestAnimationFrame(() => {
          textInputRef.current?.focus()
          textInputRef.current?.select()
        })
        return () => { cancelAnimationFrame(frame) }
      }, [editingKey])

      /** Keep the inline editor aligned when the window resizes. */
      useEffect(() => {
        if (editingKey === null) return
        const update = () => {
          const current = editingRef.current
          if (current === null) return
          const geometry = editorGeometry(current.x, current.y, current.size)
          if (geometry === null) return
          updateEditing({ ...current, ...geometry })
        }
        window.addEventListener('resize', update)
        return () => { window.removeEventListener('resize', update) }
      }, [editingKey])

      /** Auto-dismiss transient status lines. */
      useEffect(() => {
        if (status === null) return
        const timer = setTimeout(() => { setStatus(null) }, status.kind === 'error' ? 6000 : 3000)
        return () => { clearTimeout(timer) }
      }, [status])

      /** Disarm the two-step clear. */
      useEffect(() => {
        if (!clearArmed) return
        const timer = setTimeout(() => { setClearArmed(false) }, 3000)
        return () => { clearTimeout(timer) }
      }, [clearArmed])

      /** Update the editor state and its ref together. */
      function updateEditing(next) {
        editingRef.current = next
        setEditingState(next)
      }

      /** Choose a tool and mirror it into the surviving preferences. */
      function chooseTool(next) {
        preferences.tool = next
        setToolState(next)
        setStatus(null)
        setClearArmed(false)
        if (next !== 'select') setSelectedIds([])
      }

      /** Choose the stroke color. */
      function chooseStroke(next) {
        const color = safeColor(next, preferences.stroke)
        preferences.stroke = color
        setStrokeState(color)
        setStatus(null)
      }

      /** Choose the fill color. */
      function chooseFill(next) {
        const color = safeColor(next, preferences.fill)
        preferences.fill = color
        setFillState(color)
        // Picking a fill color is an intent to use it; turn the fill on too.
        if (!fillOn) {
          preferences.fillOn = true
          setFillOnState(true)
        }
      }

      /** Toggle shape fill. */
      function chooseFillOn(next) {
        preferences.fillOn = next
        setFillOnState(next)
      }

      /** Choose the stroke width. */
      function chooseStrokeWidth(next) {
        preferences.strokeWidth = next
        setStrokeWidthState(next)
      }

      /** Choose the text size. */
      function chooseTextSize(next) {
        const size = TEXT_SIZES.includes(next) ? next : preferences.textSize
        preferences.textSize = size
        setTextSizeState(size)
      }

      /** Drop the pending draft. */
      function discardDraft() {
        draftRef.current = null
        draftStartRef.current = null
        setDraftState(null)
      }

      /** Open the inline text editor for a new or existing text element. */
      function openTextEditor(point, existing) {
        const size = existing?.size ?? textSize
        const color = existing?.stroke ?? stroke
        const geometry = editorGeometry(svgRef.current, boardRef.current, existing?.x ?? point.x, existing?.y ?? point.y, size)
        if (geometry === null) return
        editorSeq += 1
        updateEditing({
          key: editorSeq,
          id: existing?.id ?? null,
          x: existing?.x ?? point.x,
          y: existing?.y ?? point.y,
          size,
          color,
          value: existing?.text ?? '',
          ...geometry,
        })
      }

      /** Commit the inline editor; empty text removes or skips the element. */
      function commitEditing() {
        const current = editingRef.current
        if (current === null) return
        editingRef.current = null
        setEditingState(null)
        const text = current.value.trim()
        if (current.id === null) {
          if (text === '') return
          const element = {
            id: nextElementId(), kind: 'text',
            x: current.x, y: current.y, text, size: current.size,
            stroke: current.color, fill: 'none', strokeWidth: 0,
          }
          commitElements([...elementsRef.current, element])
          return
        }
        const found = elementsRef.current.find((el) => el.id === current.id)
        if (found === undefined) return
        if (text === '') {
          commitElements(elementsRef.current.filter((el) => el.id !== current.id))
          return
        }
        if (found.text === text) return
        commitElements(elementsRef.current.map((el) => (el.id === current.id ? { ...el, text } : el)))
      }

      /** Cancel the inline editor without changing the scene. */
      function cancelEditing() {
        if (editingRef.current === null) return
        editingRef.current = null
        setEditingState(null)
      }

      /** Undo one step. */
      function undo() {
        const snapshot = undoScene(elementsRef.current, pastRef.current, futureRef.current)
        if (snapshot === null) return
        pastRef.current = snapshot.past
        futureRef.current = snapshot.future
        elementsRef.current = snapshot.elements
        setPastState(snapshot.past)
        setFutureState(snapshot.future)
        setElementsState(snapshot.elements)
        setSelectedIds([])
        setStatus(null)
        discardDraft()
        cacheScene(sessionId, { elements: snapshot.elements, past: snapshot.past, future: snapshot.future })
      }

      /** Redo one step. */
      function redo() {
        const snapshot = redoScene(elementsRef.current, pastRef.current, futureRef.current)
        if (snapshot === null) return
        pastRef.current = snapshot.past
        futureRef.current = snapshot.future
        elementsRef.current = snapshot.elements
        setPastState(snapshot.past)
        setFutureState(snapshot.future)
        setElementsState(snapshot.elements)
        setSelectedIds([])
        setStatus(null)
        discardDraft()
        cacheScene(sessionId, { elements: snapshot.elements, past: snapshot.past, future: snapshot.future })
      }

      /** Remove every selected element. */
      function deleteSelected() {
        if (selectedIds.length === 0) return
        const chosen = new Set(selectedIds)
        commitElements(elementsRef.current.filter((el) => !chosen.has(el.id)))
        setSelectedIds([])
      }

      /** Two-step clear to avoid a destructive single click. */
      function requestClear() {
        if (elementsRef.current.length === 0) return
        if (!clearArmed) {
          setClearArmed(true)
          setStatus({ kind: 'info', text: t('status.clearArmed') })
          return
        }
        clearNow()
      }

      /** Clear immediately; the change stays on the undo stack. */
      function clearNow() {
        if (elementsRef.current.length === 0) return
        setClearArmed(false)
        setSelectedIds([])
        discardDraft()
        setStatus({ kind: 'info', text: t('status.cleared') })
        commitElements([])
      }

      /** Add the current scene to the composer draft as one PNG. */
      async function addToMessage() {
        if (attachBusyRef.current || busy) return
        if (editingRef.current !== null) commitEditing()
        const current = elementsRef.current
        if (current.length === 0) {
          setStatus({ kind: 'error', text: t('canvas.empty') })
          return
        }
        attachBusyRef.current = true
        setBusy(true)
        setStatus(null)
        try {
          const blob = await sceneToPngBlob(current)
          if (!mountedRef.current) return
          await attachPngBlob(appCtx, sessionId, blob)
          // The page stays open: the chat keeps the panel beside it, so the
          // drawing remains available for another attachment.
          if (mountedRef.current) setStatus({ kind: 'info', text: t('status.added') })
        } catch (error) {
          if (mountedRef.current) setStatus({ kind: 'error', text: attachErrorMessage(error, t) })
        } finally {
          attachBusyRef.current = false
          if (mountedRef.current) setBusy(false)
        }
      }

      /** Pointer capture keeps the whole drag on the SVG. */
      function capturePointer(svg, event) {
        try { svg.setPointerCapture(event.pointerId) } catch { /* unsupported */ }
      }

      /** Release pointer capture if it was taken. */
      function releasePointer(svg, event) {
        try {
          if (svg !== null && typeof svg.hasPointerCapture === 'function'
            && svg.hasPointerCapture(event.pointerId)) {
            svg.releasePointerCapture(event.pointerId)
          }
        } catch { /* already released */ }
      }

      /** Start a drawing gesture. */
      function onPointerDown(event) {
        if (attachBusyRef.current || busy) return
        if (event.pointerType === 'mouse' && event.button !== 0) return
        if (editingRef.current !== null) {
          commitEditing()
        }
        const svg = svgRef.current
        if (svg === null) return
        const point = scenePoint(svg, event)
        if (point === null) return
        event.preventDefault()
        boardRef.current?.focus?.({ preventScroll: true })
        setStatus(null)
        setClearArmed(false)
        if (tool === 'text') {
          openTextEditor(point, undefined)
          return
        }
        if (tool === 'select') {
          const hit = hitTest(elementsRef.current, point)
          if (hit === undefined) {
            // Empty paper starts a marquee. Shift keeps the current selection
            // as its base, so a second drag adds to what is already selected.
            if (!event.shiftKey) setSelectedIds([])
            dragRef.current = {
              mode: 'marquee', start: point, base: event.shiftKey ? selectedIds : [],
              moved: false, last: point,
            }
            capturePointer(svg, event)
            return
          }
          if (event.shiftKey) {
            // Shift+click toggles one element without starting a move.
            setSelectedIds(selectedIds.includes(hit.id)
              ? selectedIds.filter((id) => id !== hit.id)
              : [...selectedIds, hit.id])
            return
          }
          // Clicking inside a multi-selection drags the whole selection; a
          // plain click without movement collapses it to the clicked element.
          const ids = selectedIds.includes(hit.id) && selectedIds.length > 1 ? selectedIds : [hit.id]
          setSelectedIds(ids)
          dragRef.current = {
            mode: 'move', ids, start: point, before: elementsRef.current, moved: false,
            collapseTo: ids.length > 1 ? hit.id : null,
          }
          capturePointer(svg, event)
          return
        }
        if (tool === 'eraser') {
          const hit = hitTest(elementsRef.current, point, 10)
          if (hit !== undefined) {
            commitElements(elementsRef.current.filter((el) => el.id !== hit.id))
            setSelectedIds([])
          }
          return
        }
        if (tool === 'pen') {
          const element = {
            id: nextElementId(), kind: 'stroke', points: [[n(point.x), n(point.y)]],
            stroke, fill: 'none', strokeWidth,
          }
          draftRef.current = element
          draftStartRef.current = point
          setDraftState(element)
          capturePointer(svg, event)
          return
        }
        const style = { stroke, fill: fillOn ? fill : 'none', strokeWidth }
        const element = makeShape(tool, point, point, event.shiftKey, style)
        draftRef.current = element
        draftStartRef.current = point
        setDraftState(element)
        capturePointer(svg, event)
      }

      /** Extend a move, a freehand stroke, or a shape preview. */
      function onPointerMove(event) {
        if (busy) return
        const svg = svgRef.current
        if (svg === null) return
        const drag = dragRef.current
        if (drag !== null) {
          const point = scenePoint(svg, event)
          if (point === null) return
          drag.last = point
          if (drag.mode === 'marquee') {
            const rect = marqueeRect(drag.start, point)
            if (!drag.moved && rect.w < MARQUEE_MIN_SIZE && rect.h < MARQUEE_MIN_SIZE) return
            drag.moved = true
            setMarquee(rect)
            return
          }
          const dx = point.x - drag.start.x
          const dy = point.y - drag.start.y
          if (!drag.moved && Math.hypot(dx, dy) < MOVE_MIN_DISTANCE) return
          drag.moved = true
          const chosen = new Set(drag.ids)
          const moving = drag.before.filter((el) => chosen.has(el.id))
          const delta = clampTranslationMany(moving, dx, dy)
          liveElements(moveElements(drag.before, drag.ids, delta.dx, delta.dy))
          return
        }
        const currentDraft = draftRef.current
        if (currentDraft === null) return
        const point = scenePoint(svg, event)
        if (point === null) return
        let next
        if (currentDraft.kind === 'stroke') {
          if (currentDraft.points.length >= MAX_POINTS) return
          const last = currentDraft.points[currentDraft.points.length - 1]
          if (Math.hypot(point.x - last[0], point.y - last[1]) < POINT_MIN_DISTANCE) return
          next = {
            ...currentDraft,
            points: [...currentDraft.points, [n(point.x), n(point.y)]],
          }
        } else {
          const start = draftStartRef.current
          if (start === null) return
          const style = {
            stroke: currentDraft.stroke, fill: currentDraft.fill, strokeWidth: currentDraft.strokeWidth,
          }
          next = makeShape(currentDraft.kind, start, point, event.shiftKey, style, currentDraft.id)
        }
        draftRef.current = next
        setDraftState(next)
      }

      /** Commit a move or a drawing and release capture. */
      function onPointerUp(event) {
        const svg = svgRef.current
        releasePointer(svg, event)
        const drag = dragRef.current
        if (drag !== null) {
          dragRef.current = null
          if (drag.mode === 'marquee') {
            setMarquee(null)
            if (!drag.moved) return
            const point = scenePoint(svg, event) ?? drag.last ?? drag.start
            const ids = elementsInBox(elementsRef.current, marqueeRect(drag.start, point))
            setSelectedIds(drag.base.length === 0 ? ids : [...new Set([...drag.base, ...ids])])
            return
          }
          if (!drag.moved) {
            if (drag.collapseTo !== null) setSelectedIds([drag.collapseTo])
            return
          }
          const nextPast = pushPast(pastRef.current, drag.before)
          pastRef.current = nextPast
          futureRef.current = []
          setPastState(nextPast)
          setFutureState([])
          cacheScene(sessionId, {
            elements: elementsRef.current, past: nextPast, future: [],
          })
          return
        }
        const currentDraft = draftRef.current
        if (currentDraft === null) return
        draftRef.current = null
        draftStartRef.current = null
        setDraftState(null)
        if (!meaningfulDraft(currentDraft)) return
        const next = [...elementsRef.current, currentDraft]
        const nextPast = pushPast(pastRef.current, elementsRef.current)
        pastRef.current = nextPast
        futureRef.current = []
        elementsRef.current = next
        setElementsState(next)
        setPastState(nextPast)
        setFutureState([])
        cacheScene(sessionId, { elements: next, past: nextPast, future: [] })
      }

      /** A cancelled gesture leaves the previous scene untouched. */
      function onPointerCancel(event) {
        const drag = dragRef.current
        if (drag !== null) {
          dragRef.current = null
          if (drag.mode === 'marquee') setMarquee(null)
          else liveElements(drag.before)
        }
        discardDraft()
        releasePointer(svgRef.current, event)
      }

      /** Double-click with Select or Text opens the text editor. */
      function onDoubleClick(event) {
        if (busy) return
        if (tool !== 'select' && tool !== 'text') return
        const svg = svgRef.current
        if (svg === null) return
        const point = scenePoint(svg, event)
        if (point === null) return
        const hit = hitTest(elementsRef.current, point, 10)
        if (hit !== undefined && hit.kind === 'text') {
          event.preventDefault()
          openTextEditor(point, hit)
        }
      }

      /** Nudge every selected element by one or ten units. */
      function nudge(dx, dy) {
        if (selectedIds.length === 0) return
        const chosen = new Set(selectedIds)
        const moving = elementsRef.current.filter((el) => chosen.has(el.id))
        if (moving.length === 0) return
        const delta = clampTranslationMany(moving, dx, dy)
        if (delta.dx === 0 && delta.dy === 0) return
        commitElements(moveElements(elementsRef.current, selectedIds, delta.dx, delta.dy))
      }

      /** Canvas-scoped keyboard shortcuts; never steals typing from a field. */
      function onKeyDown(event) {
        const target = event.target
        if (target instanceof HTMLElement) {
          const tag = target.tagName
          if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable) return
        }
        if (event.nativeEvent?.isComposing || event.keyCode === 229) return
        // Escape peels the panel's own layers; with nothing to dismiss it is
        // left alone so the host keeps its own Escape behavior.
        if (event.key === 'Escape') {
          if (helpOpen) {
            event.preventDefault()
            setHelpOpen(false)
          } else if (editingRef.current !== null) {
            event.preventDefault()
            cancelEditing()
          } else if (selectedIds.length > 0) {
            event.preventDefault()
            setSelectedIds([])
          }
          return
        }
        if (helpOpen) {
          if (event.key === '?' || event.key === 'F1') {
            event.preventDefault()
            setHelpOpen(false)
          }
          return
        }
        if (editingRef.current !== null) return
        if (event.key === '?' || event.key === 'F1') {
          event.preventDefault()
          setHelpOpen(true)
          return
        }
        const modifier = event.metaKey || event.ctrlKey
        if (modifier && event.key === 'Enter') {
          event.preventDefault()
          void addToMessage()
          return
        }
        if (modifier && event.key.toLowerCase() === 'z') {
          event.preventDefault()
          if (event.shiftKey) redo()
          else undo()
          return
        }
        if (modifier && event.key.toLowerCase() === 'y') {
          event.preventDefault()
          redo()
          return
        }
        if (modifier && event.key.toLowerCase() === 'a') {
          event.preventDefault()
          setSelectedIds(elementsRef.current.map((el) => el.id))
          return
        }
        if (modifier || event.altKey) return
        if ((event.key === 'Delete' || event.key === 'Backspace') && event.shiftKey) {
          event.preventDefault()
          clearNow()
          return
        }
        if (event.key === 'Delete' || event.key === 'Backspace') {
          event.preventDefault()
          if (selectedIds.length > 0) deleteSelected()
          return
        }
        if (event.key.startsWith('Arrow') && selectedIds.length > 0) {
          event.preventDefault()
          const step = event.shiftKey ? 10 : 1
          if (event.key === 'ArrowLeft') nudge(-step, 0)
          else if (event.key === 'ArrowRight') nudge(step, 0)
          else if (event.key === 'ArrowUp') nudge(0, -step)
          else if (event.key === 'ArrowDown') nudge(0, step)
          return
        }
        if (event.key === 'Enter' && target === boardRef.current) {
          const selectedElement = selectedIds.length === 1
            ? elementsRef.current.find((el) => el.id === selectedIds[0])
            : undefined
          if (selectedElement !== undefined && selectedElement.kind === 'text') {
            event.preventDefault()
            openTextEditor({ x: selectedElement.x, y: selectedElement.y }, selectedElement)
            return
          }
        }
        if (event.key === '[') {
          event.preventDefault()
          chooseStrokeWidth(cycleValue(STROKE_WIDTHS, strokeWidth, -1))
          return
        }
        if (event.key === ']') {
          event.preventDefault()
          chooseStrokeWidth(cycleValue(STROKE_WIDTHS, strokeWidth, 1))
          return
        }
        if (event.key === '-' || event.key === '_') {
          event.preventDefault()
          chooseTextSize(cycleValue(TEXT_SIZES, textSize, -1))
          return
        }
        if (event.key === '=' || event.key === '+') {
          event.preventDefault()
          chooseTextSize(cycleValue(TEXT_SIZES, textSize, 1))
          return
        }
        const digit = /^(?:Digit|Numpad)([1-9])$/.exec(event.code ?? '')
        if (digit !== null) {
          const color = PALETTE[Number(digit[1]) - 1]
          if (color !== undefined) {
            event.preventDefault()
            if (event.shiftKey) {
              chooseFill(color)
              chooseFillOn(true)
            } else {
              chooseStroke(color)
            }
          }
          return
        }
        if (event.key.toLowerCase() === 'c') {
          event.preventDefault()
          if (event.shiftKey) fillColorRef.current?.click()
          else strokeColorRef.current?.click()
          return
        }
        if (event.key.toLowerCase() === 'f') {
          event.preventDefault()
          chooseFillOn(!fillOn)
          return
        }
        const nextTool = TOOL_KEYS[event.key.toLowerCase()]
        if (nextTool !== undefined) {
          event.preventDefault()
          chooseTool(nextTool)
        }
      }

      const hasContent = elements.length > 0 || (editing !== null && editing.value.trim() !== '')
      const canAttach = !busy && hasContent
      const mac = isMacPlatform()
      const MOD = mac ? '⌘' : 'Ctrl'
      const SHIFT = mac ? '⇧' : 'Shift'
      const undoKey = mac ? '⌘Z' : 'Ctrl+Z'
      const redoKey = mac ? '⇧⌘Z' : 'Ctrl+Y'
      const deleteKey = 'Del'
      const clearKey = mac ? '⇧Del' : 'Shift+Del'
      const helpRows = [
        ['V', t('tool.select')], ['P', t('tool.pen')], ['L', t('tool.line')], ['A', t('tool.arrow')],
        ['R', t('tool.rect')], ['O', t('tool.ellipse')], ['T', t('tool.text')], ['E', t('tool.eraser')],
        ['[ / ]', t('width.label')], ['- / =', t('text.size')],
        [`1–${PALETTE.length}`, t('shortcuts.strokeColors')],
        [`${SHIFT}1–${PALETTE.length}`, t('shortcuts.fillColors')],
        ['C', t('shortcuts.strokePicker')], [`${SHIFT}C`, t('shortcuts.fillPicker')],
        ['F', t('color.fillOn')],
        [undoKey, t('action.undo')], [redoKey, t('action.redo')],
        ['Delete', t('action.delete')], [clearKey, t('action.clear')],
        ['↑ ↓ ← →', t('shortcuts.nudge')], ['Enter', t('shortcuts.editText')],
        ['Drag', t('shortcuts.marquee')], ['Shift+Click', t('shortcuts.addSelect')],
        [`${MOD}A`, t('action.selectAll')],
        [`${MOD}Enter`, t('action.attach')], ['?', t('shortcuts.help')], ['Esc', t('shortcuts.escape')],
      ]
      const helpSplit = Math.ceil(helpRows.length / 2)

      /** The inline text editor, positioned over the SVG. */
      function renderTextEditor() {
        if (editing === null) return null
        const desired = 40 + textWidth(editing.value, editing.size) * editing.scale
        const maxWidth = Math.max(140, editing.boardWidth - editing.left - 8)
        const width = clamp(desired, 140, Math.min(520, maxWidth))
        return h('input', {
          ref: textInputRef,
          className: 'dshdw-textEditor',
          style: {
            left: `${editing.left}px`,
            top: `${editing.top}px`,
            width: `${width}px`,
            fontSize: `${Math.max(11, editing.size * editing.scale)}px`,
            color: '#16181d',
          },
          value: editing.value,
          maxLength: MAX_TEXT,
          'aria-label': t('text.input'),
          onChange: (event) => {
            const current = editingRef.current
            if (current === null) return
            updateEditing({ ...current, value: event.target.value })
          },
          onKeyDown: (event) => {
            // Let the IME own Enter/Escape while a composition is active; the
            // post-composition Enter then commits the text.
            if (event.nativeEvent?.isComposing || event.keyCode === 229) return
            if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
              event.preventDefault()
              event.stopPropagation()
              commitEditing()
              void addToMessage()
              return
            }
            if (event.key === 'Enter') {
              event.preventDefault()
              event.stopPropagation()
              commitEditing()
            } else if (event.key === 'Escape') {
              event.preventDefault()
              event.stopPropagation()
              cancelEditing()
            } else {
              event.stopPropagation()
            }
          },
          onBlur: () => {
            // A newer editor may already own the ref after a same-gesture commit.
            if (editingRef.current?.key === editing.key) commitEditing()
          },
        })
      }

      const board = h('div', {
        ref: boardRef,
        className: 'dshdw-board',
        tabIndex: 0,
        role: 'group',
        'aria-label': t('canvas.label'),
        'data-dsh-drawing-board': '',
      },
      h('svg', {
        ref: svgRef,
        className: 'dshdw-canvas',
        'data-tool': tool,
        'data-dsh-drawing-canvas': '',
        viewBox: `-2 -2 ${CANVAS_W + 4} ${CANVAS_H + 4}`,
        preserveAspectRatio: 'xMidYMid meet',
        role: 'img',
        'aria-label': t('canvas.label'),
        onPointerDown,
        onPointerMove,
        onPointerUp,
        onPointerCancel,
        onDoubleClick,
      },
      h('rect', {
        x: 0, y: 0, width: CANVAS_W, height: CANVAS_H, fill: '#ffffff',
        className: 'dshdw-paper', pointerEvents: 'none',
      }),
      h('g', { pointerEvents: 'none' }, elements.map((el) => renderElement(el))),
      h('rect', {
        className: 'dshdw-paperEdge', vectorEffect: 'non-scaling-stroke',
        x: 0, y: 0, width: CANVAS_W, height: CANVAS_H,
        fill: 'none', pointerEvents: 'none',
      }),
      ...(() => {
        const byId = new Map(elements.map((el) => [el.id, el]))
        return selectedIds.map((id) => {
          const element = byId.get(id)
          if (element === undefined) return null
          const bounds = elementBounds(element)
          return h('rect', {
            key: id, className: 'dshdw-selection', vectorEffect: 'non-scaling-stroke',
            x: bounds.x - 6, y: bounds.y - 6, width: bounds.w + 12, height: bounds.h + 12,
            pointerEvents: 'none',
          })
        })
      })(),
      marquee === null ? null : h('rect', {
        className: 'dshdw-marquee', vectorEffect: 'non-scaling-stroke',
        x: marquee.x, y: marquee.y, width: marquee.w, height: marquee.h,
        pointerEvents: 'none',
      }),
      draft === null ? null : renderElement(draft)),
      elements.length === 0 && draft === null
        ? h('div', { className: 'dshdw-empty', 'aria-hidden': true }, t('canvas.empty'))
        : null,
      renderTextEditor())

      const toolbar = h('div', {
        className: 'dshdw-toolbar', role: 'toolbar', 'aria-label': t('toolbar.label'),
      },
      TOOLS.map((id) => h(ToolButton, {
        key: id, id, active: tool === id, onSelect: chooseTool, t,
      })),
      h('span', { className: 'dshdw-sep', 'aria-hidden': true }),
      STROKE_WIDTHS.map((value) => h(WidthButton, {
        key: value, value, active: strokeWidth === value, onSelect: chooseStrokeWidth, t,
      })),
      h('kbd', {
        className: 'dshdw-kbd', title: `${t('width.label')} ([ / ])`,
      }, '[ ]'),
      h('label', { className: 'dshdw-field' },
        h('span', null, t('text.size')),
        h('select', {
          value: String(textSize),
          'aria-label': `${t('text.size')} (- / =)`,
          title: `${t('text.size')} (- / =)`,
          onChange: (event) => { chooseTextSize(Number(event.target.value)) },
        }, TEXT_SIZES.map((size) => h('option', { key: size, value: String(size) }, String(size)))),
        h('kbd', { className: 'dshdw-kbd', title: `${t('text.size')} (- / =)` }, '- =')),
      h('label', { className: 'dshdw-colorField', title: `${t('color.stroke')} (C)` },
        h('span', null, t('color.stroke')),
        h('input', {
          ref: strokeColorRef,
          type: 'color', value: stroke, 'aria-label': `${t('color.stroke')} (C)`,
          onChange: (event) => { chooseStroke(event.target.value) },
        }),
        h('kbd', { className: 'dshdw-kbd', title: t('shortcuts.strokePicker') }, 'C')),
      h('button', {
        type: 'button', className: 'dshdw-fillToggle', role: 'switch', 'aria-checked': fillOn,
        title: `${t('color.fillOn')} (F)`, onClick: () => { chooseFillOn(!fillOn) },
      }, h('span', { className: 'dshdw-fillMark', 'aria-hidden': true }),
      t('color.fill'),
      h('kbd', { className: 'dshdw-kbd', title: t('color.fillOn') }, 'F')),
      h('label', {
        className: 'dshdw-fillColorField', title: `${t('color.fill')} (${SHIFT}C)`,
      },
      h('input', {
        ref: fillColorRef,
        type: 'color', className: 'dshdw-fillColor', value: fill,
        'aria-label': `${t('color.fill')} (${SHIFT}C)`,
        onChange: (event) => { chooseFill(event.target.value) },
      }),
      h('kbd', { className: 'dshdw-kbd', title: t('shortcuts.fillPicker') }, `${SHIFT}C`)),
      h('div', { className: 'dshdw-palette', 'aria-label': t('color.palette') },
        PALETTE.map((color, index) => h(Swatch, {
          key: color,
          color,
          index,
          active: stroke.toLowerCase() === color.toLowerCase(),
          onSelect: chooseStroke,
        }))),
      h('div', { className: 'dshdw-actions' },
        h(IconButton, {
          name: 'undo', label: `${t('action.undo')} (${undoKey})`,
          keyLabel: undoKey,
          disabled: past.length === 0, onClick: undo,
        }),
        h(IconButton, {
          name: 'redo', label: `${t('action.redo')} (${redoKey})`,
          keyLabel: redoKey,
          disabled: future.length === 0, onClick: redo,
        }),
        h(IconButton, {
          name: 'trash', label: `${t('action.delete')} (Delete)`,
          keyLabel: deleteKey,
          disabled: selectedIds.length === 0, onClick: deleteSelected,
        }),
        h(IconButton, {
          name: 'clear',
          label: `${clearArmed ? t('action.clearConfirm') : t('action.clear')} (${clearKey})`,
          keyLabel: clearKey,
          disabled: elements.length === 0,
          pressed: clearArmed,
          onClick: requestClear,
        })))

      const statusText = status === null ? t(`hint.${tool}`) : status.text
      const helpCard = helpOpen
        ? h('div', {
          className: 'dshdw-help', role: 'group', 'aria-label': t('shortcuts.title'),
        },
        h('div', { className: 'dshdw-helpHeader' },
          h('h3', { className: 'dshdw-helpTitle' }, t('shortcuts.title')),
          h('button', {
            type: 'button', className: 'dshdw-iconBtn',
            'aria-label': t('shortcuts.close'), title: t('shortcuts.close'),
            onClick: () => { setHelpOpen(false) },
          }, h(Glyph, { name: 'close' }))),
        h('div', { className: 'dshdw-helpColumns' },
          h('div', { className: 'dshdw-helpColumn' },
            helpRows.slice(0, helpSplit).map(([key, label]) => h('div', {
              key: `a-${key}`, className: 'dshdw-helpRow',
            }, h('kbd', null, key), h('span', null, label)))),
          h('div', { className: 'dshdw-helpColumn' },
            helpRows.slice(helpSplit).map(([key, label]) => h('div', {
              key: `b-${key}`, className: 'dshdw-helpRow',
            }, h('kbd', null, key), h('span', null, label))))),
        h('p', { className: 'dshdw-helpHint' }, t('shortcuts.hint')))
        : null

      return h('div', {
        className: 'dshdw-panel',
        'data-variant': 'tab',
        role: 'group',
        'aria-label': t('tab.title'),
        onKeyDown,
        'aria-busy': busy ? 'true' : undefined,
      },
        toolbar,
        board,
        h('div', {
          className: 'dshdw-status',
          role: 'status',
          'aria-live': 'polite',
          'data-kind': status === null ? 'hint' : status.kind,
        }, statusText),
        h('footer', { className: 'dshdw-footer' },
          h('span', { className: 'dshdw-count' }, t('count.elements', { count: elements.length })),
          h('div', { className: 'dshdw-footerActions' },
            h('button', {
              type: 'button',
              className: 'dshdw-helpBtn',
              'aria-label': t('shortcuts.help'),
              'aria-expanded': helpOpen,
              title: `${t('shortcuts.help')} (?)`,
              onClick: () => { setHelpOpen(!helpOpen) },
            }, '?'),
            h('button', {
              type: 'button',
              className: 'dshdw-btn dshdw-primary',
              disabled: !canAttach,
              title: busy ? t('action.attaching') : `${t('action.attach')} (${MOD}Enter)`,
              onClick: () => { void addToMessage() },
            }, busy
              ? h('span', null, t('action.attaching'))
              : h('span', { className: 'dshdw-btnContent' },
                h('span', null, t('action.attach')),
                h('span', { className: 'dshdw-btnKey' }, `${MOD}↵`))))),
        helpCard)
    }

    // ── tabbed local editors ──────────────────────────────────────────────────

    let excalidrawStyle = null

    /** Inject Excalidraw's stylesheet once for the lifetime of this plugin. */
    function ensureExcalidrawStyle(cssText) {
      if (excalidrawStyle !== null || typeof cssText !== 'string' || typeof document === 'undefined') return
      const style = document.createElement('style')
      style.setAttribute('data-dsh-drawing-excalidraw-style', '')
      style.textContent = cssText
      document.head.appendChild(style)
      excalidrawStyle = style
    }

    function focusPaneEditor(root, mode) {
      if (root === null || root === undefined) return
      const pane = root.querySelector(`[data-dsh-drawing-pane="${mode}"]`)
      if (pane === null) return
      const target = pane.querySelector('[data-dsh-drawing-board]')
        ?? pane.querySelector('iframe')
        ?? pane.querySelector('.excalidraw')
        ?? pane.querySelector('[data-dsh-drawing-excalidraw]')
      if (target === null) return
      try { target.focus({ preventScroll: true }) } catch { /* the browser may refuse cross-document focus */ }
    }

    const CANVAS_MODES = [
      { id: 'excalidraw', label: 'mode.excalidraw' },
      { id: 'drawio', label: 'mode.drawio' },
    ]
    const DEFAULT_MODE = CANVAS_MODES[0].id

    /** Browser tab bar + one mounted editor surface per visited mode. */
    function DrawingTabs({ sessionId, appCtx, t }) {
      const [active, setActive] = useState(DEFAULT_MODE)
      const [seen, setSeenState] = useState({ [DEFAULT_MODE]: true })
      const [focusTicket, setFocusTicket] = useState(0)
      const rootRef = useRef(null)
      const uidRef = useRef(null)
      if (uidRef.current === null) {
        uidRef.current = `dshdw-${Math.random().toString(36).slice(2, 10)}`
      }

      function activate(mode, focusEditor) {
        setActive(mode)
        setSeenState((current) => (current[mode] ? current : { ...current, [mode]: true }))
        if (focusEditor) setFocusTicket((ticket) => ticket + 1)
      }

      function onTabKeyDown(event, index) {
        let next = -1
        if (event.key === 'ArrowRight') next = (index + 1) % CANVAS_MODES.length
        else if (event.key === 'ArrowLeft') next = (index - 1 + CANVAS_MODES.length) % CANVAS_MODES.length
        else if (event.key === 'Home') next = 0
        else if (event.key === 'End') next = CANVAS_MODES.length - 1
        if (next === -1) return
        event.preventDefault()
        activate(CANVAS_MODES[next].id, false)
        requestAnimationFrame(() => {
          const tabs = rootRef.current?.querySelectorAll('[role="tab"]')
          tabs?.[next]?.focus?.({ preventScroll: true })
        })
      }

      useEffect(() => {
        if (focusTicket === 0) return undefined
        const frame = requestAnimationFrame(() => { focusPaneEditor(rootRef.current, active) })
        return () => { cancelAnimationFrame(frame) }
      }, [focusTicket, active])

      function panelFor(mode) {
        if (mode === 'drawio') {
          return h(DrawioPanel, {
            sessionId, appCtx, t, active: active === 'drawio', focusTicket,
          })
        }
        return h(ExcalidrawPanel, {
          sessionId, appCtx, t, active: active === 'excalidraw', focusTicket,
        })
      }

      const uid = uidRef.current
      return h('div', {
        ref: rootRef,
        className: 'dshdw-page',
        role: 'group',
        'aria-label': t('tab.title'),
      },
      h('div', {
        className: 'dshdw-tabbar',
        role: 'tablist',
        'aria-label': t('tabs.label'),
      }, CANVAS_MODES.map((mode, index) => {
        const selected = active === mode.id
        return h('button', {
          key: mode.id,
          type: 'button',
          role: 'tab',
          id: `${uid}-tab-${mode.id}`,
          'aria-selected': selected,
          'aria-controls': `${uid}-panel-${mode.id}`,
          tabIndex: selected ? 0 : -1,
          className: 'dshdw-tab',
          'data-active': selected ? 'true' : 'false',
          onClick: (event) => { activate(mode.id, event.detail > 0) },
          onKeyDown: (event) => { onTabKeyDown(event, index) },
        }, t(mode.label))
      })),
      h('div', { className: 'dshdw-panes' }, CANVAS_MODES.map((mode) => {
        const selected = active === mode.id
        return h('div', {
          key: mode.id,
          id: `${uid}-panel-${mode.id}`,
          role: 'tabpanel',
          'aria-labelledby': `${uid}-tab-${mode.id}`,
          'aria-hidden': selected ? undefined : 'true',
          'data-dsh-drawing-pane': mode.id,
          'data-active': selected ? 'true' : 'false',
          inert: selected ? undefined : true,
          className: 'dshdw-pane',
        }, seen[mode.id] ? panelFor(mode.id) : null)
      })))
    }

    /** The vendored loopback draw.io editor in an iframe. */
    function DrawioPanel({ sessionId, appCtx, t, active, focusTicket }) {
      const [phase, setPhase] = useState('loading')
      const [attempt, setAttempt] = useState(0)
      const [editorModule, setEditorModule] = useState(null)
      const [baseUrl, setBaseUrl] = useState(null)
      const [initialXml, setInitialXml] = useState(undefined)
      const [loaded, setLoaded] = useState(false)
      const [blank, setBlank] = useState(true)
      const [phaseError, setPhaseError] = useState(null)
      const [storageWarning, setStorageWarning] = useState(false)
      const [urlParameters] = useState(() => ({
        dark: false,
        lang: t('editor.lang') === 'en' ? 'en' : 'zh',
        libraries: true,
        noSaveBtn: true,
        saveAndExit: false,
        noExitBtn: true,
        offline: true,
        pwa: false,
        plugins: false,
        gapi: false,
        db: false,
        od: false,
        ms365: false,
        drive: false,
        picker: false,
        tr: false,
        sockets: false,
        gl: false,
        gh: false,
      }))
      const rootRef = useRef(null)
      const editorRef = useRef(null)
      const xmlRef = useRef(undefined)
      const saveTimerRef = useRef(null)
      const saveChainRef = useRef(Promise.resolve())
      const mountedRef = useRef(true)
      const focusTicketRef = useRef(0)

      function queueSave(xml) {
        if (typeof xml !== 'string') return
        const pending = saveChainRef.current.then(() => writeEditorDocument(sessionId, 'drawio', xml))
        saveChainRef.current = pending.then(() => undefined, () => undefined)
        pending.then(() => {
          if (mountedRef.current) setStorageWarning(false)
          if (xmlRef.current === xml) {
            try { editorRef.current?.setModified?.(false) } catch { /* the editor may be gone */ }
          }
        }, () => {
          if (mountedRef.current) setStorageWarning(true)
        })
      }

      function flushSave() {
        if (saveTimerRef.current !== null) {
          clearTimeout(saveTimerRef.current)
          saveTimerRef.current = null
        }
        queueSave(xmlRef.current)
      }

      useEffect(() => {
        let cancelled = false
        setPhase('loading')
        setPhaseError(null)
        setLoaded(false)
        setEditorModule(null)
        setBaseUrl(null)
        setInitialXml(undefined)
        setStorageWarning(false)
        xmlRef.current = undefined
        async function load() {
          try {
            const [nextBase, nextModule, stored] = await withTimeout(Promise.all([
              fetchDrawioBaseUrl(),
              require.async(DRAWIO_CHUNK),
              readEditorDocument(sessionId, 'drawio').catch((error) => {
                if (error?.code === 'storage') {
                  if (!cancelled) setStorageWarning(true)
                  return null
                }
                throw error
              }),
            ]), EDITOR_LOAD_TIMEOUT_MS, 'load-timeout')
            if (cancelled) return
            if (nextModule === null || nextModule.DrawioEditor === undefined
              || nextModule.DrawioEditor === null) throw codedError('drawio')
            if (stored !== null && typeof stored !== 'string') throw codedError('corrupt')
            xmlRef.current = stored
            setInitialXml(stored ?? undefined)
            setBlank(!drawioHasContent(stored))
            setEditorModule(nextModule)
            setBaseUrl(nextBase)
            setPhase('ready')
          } catch (error) {
            if (cancelled) return
            console.error('dsh-drawing: could not load the local draw.io editor', error)
            let message = { text: 'editor.loadFailed.drawio', retry: true }
            if (error?.code === 'corrupt') message = { text: 'editor.documentInvalid', retry: false }
            else if (error?.code === 'remote') message = { text: 'editor.remote.drawio', retry: false }
            else if (error?.code === 'load-timeout') message = { text: 'editor.timeout.drawio', retry: true }
            setPhaseError(message)
            setPhase('error')
          }
        }
        void load()
        return () => { cancelled = true }
      }, [sessionId, attempt])

      useEffect(() => {
        if (phase !== 'ready' || loaded) return undefined
        const timer = setTimeout(() => {
          if (!mountedRef.current) return
          setPhaseError({ text: 'editor.timeout.drawio', retry: true })
          setPhase('error')
        }, EDITOR_LOAD_TIMEOUT_MS)
        return () => { clearTimeout(timer) }
      }, [phase, loaded, attempt])

      useEffect(() => {
        mountedRef.current = true
        const onPageHide = () => { flushSave() }
        const onVisibility = () => {
          if (document.visibilityState === 'hidden') flushSave()
        }
        window.addEventListener('pagehide', onPageHide)
        document.addEventListener('visibilitychange', onVisibility)
        return () => {
          mountedRef.current = false
          window.removeEventListener('pagehide', onPageHide)
          document.removeEventListener('visibilitychange', onVisibility)
          flushSave()
        }
      }, [])

      useEffect(() => {
        if (!active || phase !== 'ready' || !loaded || focusTicket === 0
          || focusTicket === focusTicketRef.current) return undefined
        const frame = requestAnimationFrame(() => {
          const target = rootRef.current?.querySelector('iframe')
          if (target === null || target === undefined) return
          focusTicketRef.current = focusTicket
          try { target.focus({ preventScroll: true }) } catch { /* focus is best effort */ }
        })
        return () => { cancelAnimationFrame(frame) }
      }, [active, phase, loaded, focusTicket])

      function handleLoad(event) {
        setLoaded(true)
        if (typeof event?.xml === 'string') {
          xmlRef.current = event.xml
          setBlank(!drawioHasContent(event.xml))
        }
      }

      function handleAutosave(event) {
        if (typeof event?.xml !== 'string') return
        xmlRef.current = event.xml
        setBlank(!drawioHasContent(event.xml))
        if (saveTimerRef.current !== null) clearTimeout(saveTimerRef.current)
        saveTimerRef.current = setTimeout(() => {
          saveTimerRef.current = null
          queueSave(xmlRef.current)
        }, EDITOR_SAVE_DELAY_MS)
      }

      async function exportPng() {
        const editor = editorRef.current
        if (editor === null) throw codedError('export')
        let scale = 2
        for (let attemptIndex = 0; attemptIndex < 3; attemptIndex += 1) {
          const result = await withTimeout(editor.export({
            format: 'png',
            background: '#ffffff',
            transparent: false,
            scale,
          }), EDITOR_EXPORT_TIMEOUT_MS, 'export')
          const blob = dataUriToPngBlob(result?.data)
          if (blob === null) throw codedError('export')
          const dimensions = await pngBlobDimensions(blob)
          const longest = dimensions === null ? 0 : Math.max(dimensions.width, dimensions.height)
          if (longest <= EDITOR_MAX_EDGE && blob.size <= MAX_PNG_BYTES) return blob
          if (attemptIndex === 2) break
          if (longest > EDITOR_MAX_EDGE) {
            scale = Math.max(0.1, scale * (EDITOR_MAX_EDGE / longest) * 0.95)
          }
          if (blob.size > MAX_PNG_BYTES) scale = Math.max(0.1, scale * 0.7)
        }
        throw codedError('export')
      }

      const png = usePngAttach({ appCtx, sessionId, mode: 'drawio', t, exportPng })
      const ready = phase === 'ready' && editorModule !== null && baseUrl !== null
      const canAttach = ready && loaded && !blank
      const waiting = phase === 'loading' || (phase === 'ready' && !loaded)
      const footerHint = ready && loaded
        ? (blank ? t('editor.empty') : t('editor.hint.drawio'))
        : undefined
      const disabledHint = waiting
        ? t('editor.loading.drawio')
        : ready && loaded && blank ? t('editor.empty') : undefined
      const retry = () => { setAttempt((value) => value + 1) }
      let body
      if (ready) {
        body = h(EditorErrorBoundary, { key: attempt, t, onRetry: retry },
          h(editorModule.DrawioEditor, {
            ref: editorRef,
            baseUrl,
            urlParameters,
            xml: initialXml,
            autosave: true,
            title: t('editor.title.drawio'),
            onLoad: handleLoad,
            onAutosave: handleAutosave,
          }))
      } else if (phase === 'error' && phaseError !== null) {
        body = h(EditorState, {
          kind: 'error',
          text: t(phaseError.text),
          actionLabel: phaseError.retry ? t('editor.retry') : undefined,
          onAction: phaseError.retry ? retry : undefined,
        })
      } else {
        body = h(EditorState, { kind: 'loading', text: t('editor.loading.drawio') })
      }
      return h('div', {
        ref: rootRef,
        className: 'dshdw-panel dshdw-localPanel',
        'aria-busy': phase !== 'ready' || png.busy ? 'true' : undefined,
      },
      h('div', { className: 'dshdw-editorBody' }, body),
      h(EditorFooter, {
        t,
        busy: png.busy,
        canAttach,
        onAttach: png.add,
        status: png.status,
        warning: storageWarning,
        hint: footerHint,
        disabledHint,
      }))
    }

    /** The lazily loaded, locally bundled Excalidraw React component. */
    function ExcalidrawPanel({ sessionId, appCtx, t, active, focusTicket }) {
      const [phase, setPhase] = useState('loading')
      const [attempt, setAttempt] = useState(0)
      const [editorModule, setEditorModule] = useState(null)
      const [initialData, setInitialData] = useState(null)
      const [blank, setBlank] = useState(true)
      const [phaseError, setPhaseError] = useState(null)
      const [storageWarning, setStorageWarning] = useState(false)
      const rootRef = useRef(null)
      const editorRef = useRef(null)
      const saveTimerRef = useRef(null)
      const saveChainRef = useRef(Promise.resolve())
      const lastSavedRef = useRef(null)
      const mountedRef = useRef(true)
      const focusTicketRef = useRef(0)

      function queueSave(json) {
        if (typeof json !== 'string') return
        const pending = saveChainRef.current.then(() => writeEditorDocument(sessionId, 'excalidraw', json))
        saveChainRef.current = pending.then(() => undefined, () => undefined)
        pending.then(() => {
          if (mountedRef.current) {
            setStorageWarning(false)
            lastSavedRef.current = json
          }
        }, () => {
          if (mountedRef.current) setStorageWarning(true)
          if (lastSavedRef.current === json) lastSavedRef.current = null
        })
      }

      function flushSave() {
        if (saveTimerRef.current !== null) {
          clearTimeout(saveTimerRef.current)
          saveTimerRef.current = null
        }
        const handle = editorRef.current
        if (handle === null) return
        let json
        try {
          json = handle.getSceneJson()
        } catch {
          return
        }
        if (typeof json !== 'string' || json === lastSavedRef.current) return
        lastSavedRef.current = json
        queueSave(json)
      }

      useEffect(() => {
        let cancelled = false
        setPhase('loading')
        setPhaseError(null)
        setEditorModule(null)
        setInitialData(null)
        setStorageWarning(false)
        lastSavedRef.current = null
        async function load() {
          try {
            const [nextModule, stored] = await withTimeout(Promise.all([
              require.async(EXCALIDRAW_CHUNK),
              readEditorDocument(sessionId, 'excalidraw').catch((error) => {
                if (error?.code === 'storage') {
                  if (!cancelled) setStorageWarning(true)
                  return null
                }
                throw error
              }),
            ]), EDITOR_LOAD_TIMEOUT_MS, 'load-timeout')
            if (cancelled) return
            if (nextModule === null || typeof nextModule.ExcalidrawEditor !== 'function') {
              throw codedError('excalidraw')
            }
            let nextInitial
            if (stored !== null) {
              nextInitial = readExcalidrawDocument(stored)
              lastSavedRef.current = stored
            } else {
              nextInitial = {
                type: 'excalidraw',
                version: 2,
                source: 'dsh-drawing',
                elements: [],
                appState: {
                  viewBackgroundColor: '#ffffff',
                  showWelcomeScreen: false,
                  theme: 'light',
                },
                files: {},
                scrollToContent: false,
              }
            }
            ensureExcalidrawStyle(nextModule.cssText)
            setInitialData(nextInitial)
            setBlank(!nextInitial.elements.some((element) => element !== null
              && typeof element === 'object' && element.isDeleted !== true))
            setEditorModule(nextModule)
            setPhase('ready')
          } catch (error) {
            if (cancelled) return
            console.error('dsh-drawing: could not load Excalidraw', error)
            let message = { text: 'editor.loadFailed.excalidraw', retry: true }
            if (error?.code === 'corrupt') message = { text: 'editor.documentInvalid', retry: false }
            else if (error?.code === 'load-timeout') message = { text: 'editor.timeout.excalidraw', retry: true }
            setPhaseError(message)
            setPhase('error')
          }
        }
        void load()
        return () => { cancelled = true }
      }, [sessionId, attempt])

      useEffect(() => {
        mountedRef.current = true
        const onPageHide = () => { flushSave() }
        const onVisibility = () => {
          if (document.visibilityState === 'hidden') flushSave()
        }
        window.addEventListener('pagehide', onPageHide)
        document.addEventListener('visibilitychange', onVisibility)
        return () => {
          mountedRef.current = false
          window.removeEventListener('pagehide', onPageHide)
          document.removeEventListener('visibilitychange', onVisibility)
          flushSave()
        }
      }, [])

      useEffect(() => {
        if (!active || phase !== 'ready' || focusTicket === 0
          || focusTicket === focusTicketRef.current) return undefined
        const frame = requestAnimationFrame(() => {
          const root = rootRef.current
          const target = root?.querySelector('.excalidraw')
            ?? root?.querySelector('[data-dsh-drawing-excalidraw]')
          if (target === null || target === undefined) return
          focusTicketRef.current = focusTicket
          try { target.focus({ preventScroll: true }) } catch { /* best effort */ }
        })
        return () => { cancelAnimationFrame(frame) }
      }, [active, phase, focusTicket])

      function handleSceneChange(info) {
        if (info !== null && typeof info === 'object' && typeof info.blank === 'boolean') {
          setBlank(info.blank)
        }
        if (saveTimerRef.current !== null) clearTimeout(saveTimerRef.current)
        saveTimerRef.current = setTimeout(() => {
          saveTimerRef.current = null
          flushSave()
        }, EDITOR_SAVE_DELAY_MS)
      }

      async function exportPng() {
        const handle = editorRef.current
        if (handle === null) throw codedError('export')
        const blob = await withTimeout(handle.getPngBlob(), EDITOR_EXPORT_TIMEOUT_MS, 'export')
        if (!(blob instanceof Blob)) throw codedError('export')
        return blob
      }

      const png = usePngAttach({ appCtx, sessionId, mode: 'excalidraw', t, exportPng })
      const ready = phase === 'ready' && editorModule !== null && initialData !== null
      const canAttach = ready && !blank
      const footerHint = ready
        ? (blank ? t('editor.empty') : t('editor.hint.excalidraw'))
        : undefined
      const disabledHint = phase === 'loading'
        ? t('editor.loading.excalidraw')
        : ready && blank ? t('editor.empty') : undefined
      const retry = () => { setAttempt((value) => value + 1) }
      let body
      if (ready) {
        body = h(EditorErrorBoundary, { key: attempt, t, onRetry: retry },
          h(editorModule.ExcalidrawEditor, {
            initialData,
            apiRef: editorRef,
            onSceneChange: handleSceneChange,
            langCode: t('editor.lang'),
          }))
      } else if (phase === 'error' && phaseError !== null) {
        body = h(EditorState, {
          kind: 'error',
          text: t(phaseError.text),
          actionLabel: phaseError.retry ? t('editor.retry') : undefined,
          onAction: phaseError.retry ? retry : undefined,
        })
      } else {
        body = h(EditorState, { kind: 'loading', text: t('editor.loading.excalidraw') })
      }
      return h('div', {
        ref: rootRef,
        className: 'dshdw-panel dshdw-localPanel',
        'aria-busy': phase !== 'ready' || png.busy ? 'true' : undefined,
      },
      h('div', { className: 'dshdw-editorBody' }, body),
      h(EditorFooter, {
        t,
        busy: png.busy,
        canAttach,
        onAttach: png.add,
        status: png.status,
        warning: storageWarning,
        hint: footerHint,
        disabledHint,
      }))
    }

    // ── styles ────────────────────────────────────────────────────────────────

    const STYLE = `
.dshdw-panel {
  position: relative;
  display: flex;
  flex-direction: column;
  width: 100%;
  height: 100%;
  min-width: 0;
  min-height: 0;
  box-sizing: border-box;
  overflow: hidden;
  color: var(--dsw-alias-label-primary);
  font-size: var(--dsh-content-font-size-secondary, 13px);
  background: var(--dsw-alias-bg-base);
  /* The compact toolbar queries this box, not the frame's width. */
  container: drawing / inline-size;
}
.dshdw-page {
  display: flex;
  flex-direction: column;
  width: 100%;
  height: 100%;
  min-width: 0;
  min-height: 0;
  box-sizing: border-box;
  overflow: hidden;
  color: var(--dsw-alias-label-primary);
  font-size: var(--dsh-content-font-size-secondary, 13px);
  background: var(--dsw-alias-bg-base);
  container: drawingPage / inline-size;
}
.dshdw-tabbar {
  display: flex;
  flex: none;
  align-items: stretch;
  gap: 2px;
  padding: 4px 8px 0;
  overflow-x: auto;
  border-bottom: 1px solid var(--dsw-alias-border-l1);
  background: var(--dsw-alias-bg-base);
  scrollbar-width: none;
}
.dshdw-tabbar::-webkit-scrollbar { display: none; }
.dshdw-tab {
  position: relative;
  flex: none;
  padding: 7px 12px 8px;
  border: 0;
  border-radius: 7px 7px 0 0;
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  font: inherit;
  font-size: 12px;
  font-weight: 500;
  line-height: 18px;
  white-space: nowrap;
  cursor: pointer;
}
.dshdw-tab:hover { color: var(--dsw-alias-label-primary); background: var(--dsw-alias-bg-layer-1); }
.dshdw-tab[data-active='true'] { color: var(--dsw-alias-label-primary); }
.dshdw-tab[data-active='true']::after {
  content: '';
  position: absolute;
  right: 10px;
  bottom: 0;
  left: 10px;
  height: 2px;
  border-radius: 2px;
  background: var(--dsw-alias-brand-primary);
}
.dshdw-tab:focus-visible {
  outline: 2px solid var(--dsw-alias-brand-primary);
  outline-offset: -2px;
}
.dshdw-panes {
  position: relative;
  flex: 1 1 auto;
  min-width: 0;
  min-height: 0;
}
.dshdw-pane {
  position: absolute;
  inset: 0;
  display: flex;
  min-width: 0;
  min-height: 0;
  visibility: hidden;
  pointer-events: none;
}
.dshdw-pane[data-active='true'] {
  visibility: visible;
  pointer-events: auto;
}
.dshdw-pane > * {
  flex: 1 1 auto;
  min-width: 0;
  min-height: 0;
}
.dshdw-localPanel { background: var(--dsw-alias-bg-base); }
.dshdw-editorBody {
  position: relative;
  flex: 1 1 auto;
  min-width: 0;
  min-height: 0;
  overflow: hidden;
  background: #ffffff;
}
.dshdw-editorBody > * {
  width: 100%;
  height: 100%;
}
.dshdw-excalidrawHost {
  position: relative;
  width: 100%;
  height: 100%;
  min-width: 0;
  min-height: 0;
  overflow: hidden;
  background: #ffffff;
}
.dshdw-editorState {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 12px;
  box-sizing: border-box;
  padding: 24px;
  background: #ffffff;
  color: #6b7280;
  text-align: center;
}
.dshdw-editorState[data-kind='error'] { color: #b42318; }
.dshdw-editorState .dshdw-btn {
  color: #16181d;
  border-color: #d1d5db;
}
.dshdw-editorState .dshdw-btn:hover:not(:disabled) { background: #f3f4f6; }
.dshdw-editorStateText {
  max-width: 340px;
  margin: 0;
  font-size: 13px;
  line-height: 20px;
}
.dshdw-spinner {
  width: 20px;
  height: 20px;
  box-sizing: border-box;
  border: 2px solid #d1d5db;
  border-top-color: var(--dsw-alias-brand-primary);
  border-radius: 50%;
  animation: dshdw-spin 0.8s linear infinite;
}
@keyframes dshdw-spin { to { transform: rotate(360deg); } }
.dshdw-editorStatus {
  flex: 1 1 auto;
  min-width: 0;
  overflow: hidden;
  color: var(--dsw-alias-label-secondary);
  font-size: 12px;
  line-height: 18px;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.dshdw-editorStatus[data-kind='error'] { color: var(--dsw-alias-state-error-primary); }
@container drawingPage (max-width: 340px) {
  .dshdw-tab { padding-right: 9px; padding-left: 9px; }
}
/* A tab chip already names the page, so the body opens straight into tools. */
.dshdw-helpBtn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  flex: none;
  padding: 0;
  border: 1px solid transparent;
  border-radius: 8px;
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  font: inherit;
  font-size: 14px;
  font-weight: 600;
  cursor: pointer;
}
.dshdw-helpBtn:hover { background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-primary); }
.dshdw-helpBtn[aria-expanded='true'] {
  background: color-mix(in srgb, var(--dsw-alias-brand-primary) 12%, transparent);
  color: var(--dsw-alias-brand-primary);
}
.dshdw-help {
  position: absolute;
  top: 8px;
  right: 8px;
  z-index: 4;
  width: min(460px, calc(100% - 16px));
  max-height: calc(100% - 16px);
  overflow: auto;
  padding: 12px 14px;
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 12px;
  background: var(--dsw-alias-bg-overlay);
  box-shadow: var(--dsw-elevation-prominent, 0 16px 40px rgba(0, 0, 0, 0.24));
}
.dshdw-helpHeader {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 8px;
}
.dshdw-helpTitle {
  margin: 0;
  font-size: 13px;
  line-height: 20px;
  font-weight: 600;
  color: var(--dsw-alias-label-primary);
}
.dshdw-helpColumns {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 2px 16px;
}
.dshdw-helpColumn {
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.dshdw-helpRow {
  display: flex;
  align-items: baseline;
  gap: 8px;
  min-height: 22px;
  font-size: 12px;
  line-height: 18px;
}
.dshdw-helpRow kbd {
  display: inline-block;
  min-width: 44px;
  padding: 0 4px;
  box-sizing: border-box;
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 4px;
  background: var(--dsw-alias-bg-layer-1);
  color: var(--dsw-alias-label-primary);
  font: inherit;
  font-size: 11px;
  line-height: 16px;
  text-align: center;
  white-space: nowrap;
}
.dshdw-helpRow span {
  color: var(--dsw-alias-label-secondary);
}
.dshdw-helpHint {
  margin: 8px 0 0;
  font-size: 11px;
  line-height: 16px;
  color: var(--dsw-alias-label-secondary);
}
.dshdw-toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 10px;
  padding: 10px 16px;
  border-bottom: 1px solid var(--dsw-alias-border-l1);
  background: var(--dsw-alias-bg-layer-1);
  flex: none;
}
.dshdw-tool {
  display: inline-flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 2px;
  min-width: 46px;
  height: 46px;
  padding: 4px 6px;
  box-sizing: border-box;
  border: 1px solid transparent;
  border-radius: 8px;
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  font: inherit;
  font-size: 11px;
  line-height: 14px;
  cursor: pointer;
}
.dshdw-tool:hover {
  background: var(--dsw-alias-bg-layer-2);
  color: var(--dsw-alias-label-primary);
}
.dshdw-tool[aria-pressed='true'] {
  background: color-mix(in srgb, var(--dsw-alias-brand-primary) 12%, transparent);
  border-color: color-mix(in srgb, var(--dsw-alias-brand-primary) 36%, transparent);
  color: var(--dsw-alias-brand-primary);
}
.dshdw-toolLabel {
  display: inline-flex;
  align-items: baseline;
  gap: 2px;
}
.dshdw-toolKey {
  font-size: 9px;
  line-height: 10px;
  opacity: 0.7;
}
.dshdw-kbd {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 18px;
  height: 18px;
  padding: 0 4px;
  box-sizing: border-box;
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 4px;
  background: var(--dsw-alias-bg-layer-2);
  color: var(--dsw-alias-label-secondary);
  font: inherit;
  font-size: 10px;
  line-height: 16px;
  white-space: nowrap;
}
.dshdw-sep {
  width: 1px;
  height: 24px;
  background: var(--dsw-alias-border-l1);
  flex: none;
}
.dshdw-width {
  display: inline-flex;
  flex-direction: row;
  align-items: center;
  justify-content: center;
  gap: 5px;
  width: 42px;
  height: 34px;
  padding: 0;
  border: 1px solid transparent;
  border-radius: 8px;
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  font: inherit;
  cursor: pointer;
}
.dshdw-width:hover { background: var(--dsw-alias-bg-layer-2); }
.dshdw-width[aria-pressed='true'] {
  background: color-mix(in srgb, var(--dsw-alias-brand-primary) 12%, transparent);
  color: var(--dsw-alias-brand-primary);
}
.dshdw-widthMark {
  display: block;
  width: 16px;
  border-radius: 99px;
  background: currentColor;
}
.dshdw-widthNum {
  font-size: 10px;
  line-height: 10px;
}
.dshdw-field {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  color: var(--dsw-alias-label-secondary);
}
.dshdw-field select {
  height: 28px;
  padding: 0 6px;
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 6px;
  background: var(--dsw-alias-bg-layer-2);
  color: var(--dsw-alias-label-primary);
  font: inherit;
  font-size: 12px;
}
.dshdw-colorField {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  color: var(--dsw-alias-label-secondary);
}
.dshdw-colorField input[type='color'],
.dshdw-fillColor {
  width: 28px;
  height: 28px;
  padding: 2px;
  box-sizing: border-box;
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 6px;
  background: var(--dsw-alias-bg-layer-2);
  cursor: pointer;
}
.dshdw-colorField input[type='color']::-webkit-color-swatch-wrapper { padding: 0; }
.dshdw-colorField input[type='color']::-webkit-color-swatch { border: none; border-radius: 4px; }
.dshdw-fillColor:disabled { opacity: 0.45; cursor: default; }
.dshdw-fillColorField {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}
.dshdw-fillToggle {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 28px;
  padding: 0 8px;
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 6px;
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  font: inherit;
  font-size: 12px;
  cursor: pointer;
}
.dshdw-fillToggle[aria-checked='true'] {
  background: color-mix(in srgb, var(--dsw-alias-brand-primary) 12%, transparent);
  border-color: color-mix(in srgb, var(--dsw-alias-brand-primary) 36%, transparent);
  color: var(--dsw-alias-brand-primary);
}
.dshdw-fillMark {
  display: block;
  width: 11px;
  height: 11px;
  border: 1.5px solid currentColor;
  border-radius: 2px;
  background: color-mix(in srgb, currentColor 22%, transparent);
}
.dshdw-palette {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}
.dshdw-swatchItem {
  display: inline-flex;
  flex-direction: column;
  align-items: center;
  gap: 1px;
}
.dshdw-swatchKey {
  font-size: 9px;
  line-height: 10px;
  color: var(--dsw-alias-label-secondary);
}
.dshdw-swatch {
  width: 22px;
  height: 22px;
  padding: 0;
  box-sizing: border-box;
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: 5px;
  cursor: pointer;
}
.dshdw-swatch[aria-pressed='true'] {
  outline: 2px solid var(--dsw-alias-brand-primary);
  outline-offset: 1px;
}
.dshdw-actions {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  margin-left: auto;
}
.dshdw-iconBtn {
  display: inline-flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 1px;
  width: auto;
  min-width: 40px;
  height: 44px;
  padding: 2px 4px;
  box-sizing: border-box;
  border: 1px solid transparent;
  border-radius: 6px;
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  cursor: pointer;
}
.dshdw-iconBtn:hover:not(:disabled) {
  background: var(--dsw-alias-bg-layer-2);
  color: var(--dsw-alias-label-primary);
}
.dshdw-iconBtn[aria-pressed='true'] {
  background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 12%, transparent);
  color: var(--dsw-alias-state-error-primary);
}
.dshdw-iconBtn:disabled { opacity: 0.4; cursor: default; }
.dshdw-actionKey {
  font-size: 9px;
  line-height: 10px;
  color: var(--dsw-alias-label-secondary);
  white-space: nowrap;
}
.dshdw-helpHeader .dshdw-iconBtn {
  flex-direction: row;
  width: 32px;
  min-width: 32px;
  height: 32px;
  padding: 0;
}
.dshdw-board {
  position: relative;
  display: flex;
  flex: 1;
  min-height: 0;
  margin: 12px 16px;
  border-radius: 10px;
  background: var(--dsw-alias-bg-base);
  overflow: hidden;
  outline: none;
}
.dshdw-canvas {
  display: block;
  width: 100%;
  height: 100%;
  touch-action: none;
  user-select: none;
  -webkit-user-select: none;
  cursor: crosshair;
}
.dshdw-canvas[data-tool='select'] { cursor: default; }
.dshdw-canvas[data-tool='text'] { cursor: text; }
.dshdw-canvas[data-tool='eraser'] { cursor: cell; }
/* The board owns the panel's shortcuts, so show where the keys go. */
.dshdw-board:focus-visible {
  outline: 2px solid var(--dsw-alias-brand-primary);
  outline-offset: -2px;
}
.dshdw-paper {
  filter: drop-shadow(0 1px 6px rgba(0, 0, 0, 0.14));
}
.dshdw-paperEdge {
  fill: none;
  stroke: #94a3b8;
  stroke-width: 1px;
}
.dshdw-selection {
  fill: none;
  stroke: #4d6bfe;
  stroke-width: 1.5;
  stroke-dasharray: 6 4;
  filter: drop-shadow(0 0 1px rgba(255, 255, 255, 0.95));
}
.dshdw-marquee {
  fill: rgba(77, 107, 254, 0.08);
  stroke: #4d6bfe;
  stroke-width: 1.5;
  stroke-dasharray: 6 4;
  filter: drop-shadow(0 0 1px rgba(255, 255, 255, 0.95));
}
.dshdw-empty {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
  pointer-events: none;
  color: #6b7280;
  font-size: 13px;
  text-align: center;
}
.dshdw-textEditor {
  position: absolute;
  z-index: 2;
  box-sizing: border-box;
  padding: 3px 6px;
  border: 1px solid var(--dsw-alias-brand-primary);
  border-radius: 6px;
  background: #ffffff;
  color: #16181d;
  box-shadow: 0 4px 14px rgba(0, 0, 0, 0.18);
  font-family: ${FONT_FAMILY};
  line-height: 1.25;
  outline: none;
}
.dshdw-status {
  flex: none;
  min-height: 20px;
  padding: 0 12px 4px;
  font-size: 12px;
  line-height: 18px;
  color: var(--dsw-alias-label-secondary);
}
.dshdw-status[data-kind='error'] { color: var(--dsw-alias-state-error-primary); }
.dshdw-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 8px 12px max(8px, env(safe-area-inset-bottom, 0px));
  border-top: 1px solid var(--dsw-alias-border-l1);
  flex: none;
}
.dshdw-count {
  font-size: 12px;
  color: var(--dsw-alias-label-secondary);
}
.dshdw-footerActions {
  display: flex;
  align-items: center;
  gap: 8px;
}
.dshdw-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  height: 32px;
  padding: 0 14px;
  box-sizing: border-box;
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: 8px;
  background: transparent;
  color: var(--dsw-alias-label-primary);
  font: inherit;
  font-size: 13px;
  cursor: pointer;
}
.dshdw-btn:hover:not(:disabled) { background: var(--dsw-alias-bg-layer-1); }
.dshdw-btn:disabled { opacity: 0.5; cursor: not-allowed; }
.dshdw-btnKey {
  font-size: 10px;
  line-height: 16px;
  padding: 0 4px;
  border-radius: 4px;
  background: color-mix(in srgb, currentColor 12%, transparent);
  opacity: 0.9;
}
.dshdw-btnContent {
  display: inline-flex;
  align-items: center;
  gap: 8px;
}
.dshdw-primary {
  border-color: var(--dsw-alias-button-primary-fill, var(--dsw-alias-brand-primary));
  background: var(--dsw-alias-button-primary-fill, var(--dsw-alias-brand-primary));
  color: var(--dsw-alias-label-primary-foreground, #ffffff);
  font-weight: 600;
}
.dshdw-primary:hover:not(:disabled) {
  filter: brightness(1.05);
}
@media (max-width: 720px) {
  .dshdw-toolLabel { font-size: 10px; }
}
/* The panel is a column of the frame, so its own width — not the viewport's —
   decides how much chrome fits. Below 480px the shortcut hints and control
   labels give way, and every control stays reachable by wrap and by title. */
@container drawing (max-width: 480px) {
  .dshdw-toolLabel,
  .dshdw-toolKey,
  .dshdw-actionKey,
  .dshdw-swatchKey,
  .dshdw-kbd,
  .dshdw-sep,
  .dshdw-count,
  .dshdw-widthNum { display: none; }
  .dshdw-toolbar { padding: 6px 8px; gap: 3px 6px; }
  .dshdw-tool { min-width: 30px; width: 30px; height: 30px; padding: 3px; }
  .dshdw-width { width: 28px; height: 28px; gap: 0; }
  .dshdw-widthMark { width: 12px; }
  .dshdw-iconBtn { min-width: 28px; width: 28px; height: 28px; padding: 2px; }
  .dshdw-swatch { width: 20px; height: 20px; }
  .dshdw-swatchItem { gap: 0; }
  .dshdw-field,
  .dshdw-colorField { gap: 0; }
  .dshdw-field > span,
  .dshdw-colorField > span { display: none; }
  .dshdw-field select { height: 26px; padding: 0 4px; }
  .dshdw-colorField { gap: 3px; }
  .dshdw-colorField input[type='color'],
  .dshdw-fillColor { width: 26px; height: 26px; padding: 1px; }
  .dshdw-fillToggle { height: 26px; padding: 0 6px; }
  .dshdw-board { margin: 6px 8px; border-radius: 8px; }
  .dshdw-status { padding: 0 10px 2px; }
  .dshdw-footer { justify-content: flex-end; padding: 6px 8px max(6px, env(safe-area-inset-bottom, 0px)); gap: 6px; }
  .dshdw-editorStatus { white-space: normal; }
  .dshdw-help { top: 6px; right: 6px; width: calc(100% - 12px); max-height: calc(100% - 12px); }
  .dshdw-helpColumns { grid-template-columns: 1fr; }
}
/* Very narrow: the toolbar scrolls itself instead of squeezing the paper. */
@container drawing (max-width: 340px) {
  .dshdw-toolbar { overflow-y: auto; max-height: 38%; }
  .dshdw-btnKey { display: none; }
}
`

    // ── plugin ────────────────────────────────────────────────────────────────

    /** Mount the right-Sidebar page type, its page, the guide card, and their copy. */
    function apply(ctx) {
      // Every contribution belongs to the right Sidebar. Without its services
      // nothing is registered at all, so an older Harness simply has no drawing
      // entry instead of a command that cannot open anything.
      ctx.inject(['sidebarRight', 'sidebarRightTabs'], (sub) => {
        const t = sub.locale.bind(NS)
        sub.effect(() => sub.locale.register(NS, dictionaries), 'drawing: copy')
        sub.effect(() => {
          const style = document.createElement('style')
          style.setAttribute('data-dsh-drawing', '')
          style.textContent = STYLE
          document.head.appendChild(style)
          return () => {
            style.remove()
            if (excalidrawStyle !== null) {
              excalidrawStyle.remove()
              excalidrawStyle = null
            }
          }
        }, 'drawing: stylesheet')

        // One client-owned command. Its name is `draw`, while the localized
        // label is 绘画 / Drawing, so the slash menu renders the gray `draw`
        // alias exactly like the built-in rows (询问 ask, 权限 permission).
        sub.effect(() => sub.commandUi.register({
          name: COMMAND,
          label: () => t('command.title'),
          description: () => t('command.description'),
          icon: DrawGlyph,
          available: () => true,
          ui: {
            kind: 'action',
            run: (session) => { openDrawing(sub, session.sessionId, t) },
          },
        }), 'drawing: command')

        // Stage one: what the `drawing` page IS. `extension` is the band for a
        // type from outside the product; `keepMounted` keeps the paper, the
        // undo stack, and an in-progress gesture while the tab is hidden.
        sub.effect(() => sub.sidebarRightTabs.register({
          id: TAB_ID,
          kind: TAB_KIND,
          priority: 'extension',
          keepMounted: true,
          title: () => t('tab.title'),
          guide: [{
            id: 'canvas',
            order: 15,
            title: () => t('guide.title'),
            description: () => t('guide.description'),
            icon: DrawGlyph,
          }],
        }), 'drawing: tab type')

        // Stage two: the page itself, in the seat keyed by the type's own id.
        sub.effect(() => sub.slots.inject('sidebar.right.pane.tab', () => sub.slots.register({
          name: 'sidebar.right.pane.tab',
          key: TAB_ID,
          locale: NS,
        }, (props) => h(DrawingTabs, {
          key: String(props.sessionId),
          sessionId: props.sessionId,
          appCtx: sub,
          t: typeof props.t === 'function' ? props.t : t,
        }))), 'drawing: tab body')
      })
    }

    const plugin = { inject: ['slots', 'locale', 'sessions', 'commandUi'], apply }

    if (globalThis.__DSH_DRAWING_TEST__ === true) {
      plugin.__test__ = {
        COMMAND,
        TAB_KIND,
        TAB_ID,
        CANVAS_W,
        CANVAS_H,
        PALETTE,
        TOOLS,
        dictionaries,
        escapeXml,
        serializeScene,
        sanitizeScene,
        sanitizeElement,
        translateElement,
        elementBounds,
        hitTest,
        distanceToSegment,
        constrainBox,
        constrainLine,
        arrowHead,
        clampTranslation,
        clampTranslationMany,
        moveElements,
        marqueeRect,
        elementsInBox,
        cycleValue,
        TOOL_SHORTCUTS,
        attachmentFileName,
        applyMatrix,
        applyInverseMatrix,
        pushPast,
        undoScene,
        redoScene,
        openDrawing,
        preferences,
        CANVAS_MODES,
        DEFAULT_MODE,
        DRAWIO_CONFIG_ROUTE,
        attachPngBlob,
        checkedDrawioBaseUrl,
        isLocalUiAddress,
        dataUriToPngBlob,
        drawioHasContent,
        readExcalidrawDocument,
      }
    }
    return plugin
  },
})
// dsh-drawing editor chunks: 70f26c75bf15
