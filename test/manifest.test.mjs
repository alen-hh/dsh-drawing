/**
 * Static checks for the dsh-drawing bundle: manifest wiring, the Host's local
 * draw.io assets, localized metadata, the generated lazy chunks and the icon.
 */

import assert from 'node:assert/strict'
import { access, readFile, stat } from 'node:fs/promises'
import { test } from 'node:test'

const root = new URL('../', import.meta.url)

/** @returns one package file as UTF-8. */
function readText(name) {
  return readFile(new URL(name, root), 'utf8')
}

test('the package is a dsh bundle with a web client half', async () => {
  const manifest = JSON.parse(await readText('package.json'))
  assert.ok(manifest.name.startsWith('dsh-'), 'the package name uses the dsh- prefix')
  assert.equal(manifest.name, 'dsh-drawing')
  assert.equal(manifest.private, undefined, 'the package is publishable')
  assert.equal(manifest.license, 'MIT')
  assert.equal(manifest.author, 'Alen Hu')
  assert.equal(manifest.homepage, 'https://github.com/alen-hh/dsh-drawing#readme')
  assert.equal(manifest.repository.url, 'git+https://github.com/alen-hh/dsh-drawing.git')
  assert.equal(manifest.bugs.url, 'https://github.com/alen-hh/dsh-drawing/issues')
  assert.ok(manifest.keywords.includes('dsh-plugin'))
  assert.equal(manifest.publishConfig.registry, 'https://registry.npmjs.org/')
  assert.equal(manifest.type, 'module')
  assert.equal(manifest.version, '0.4.1')

  assert.deepEqual(manifest.exports, {
    '.': './index.js',
    './client': './client.js',
    './locale/*.json': './locale/*.json',
    './icon': './icon.svg',
  })
  for (const file of [
    'index.js', 'client.js', 'client.drawio.js', 'client.excalidraw.js', 'cordis.patch.yml',
    'locale/*.json', 'README.md', 'README.zh.md', 'vendor/drawio', 'THIRD_PARTY_NOTICES.md',
    'LICENSE', 'src', 'scripts', 'test', 'icon.svg',
  ]) {
    assert.ok(manifest.files.includes(file), `files includes ${file}`)
  }

  assert.equal(manifest.dsh.bundle.patch, './cordis.patch.yml')
  assert.equal(manifest.dsh.client.platform, 'web')
  assert.equal(manifest.dsh.client.immediately, true)
  assert.ok(manifest.dsh.client.inject.includes('@deepseek-ai/dsh-client-ui-commands'))
  assert.equal(manifest.scripts.build, 'node scripts/build-editors.mjs')

  assert.equal(manifest.devDependencies['@excalidraw/excalidraw'], '0.18.1')
  assert.equal(manifest.devDependencies['@drawio/react'], '0.1.0')
  assert.equal(typeof manifest.devDependencies.esbuild, 'string')
})

test('the patch inserts exactly the dsh-drawing host row', async () => {
  const patch = await readText('cordis.patch.yml')
  assert.match(patch, /- insert:/)
  assert.match(patch, /id: drawing/)
  assert.match(patch, /name: 'dsh-drawing'/)
  assert.equal((patch.match(/- insert:/g) ?? []).length, 1)
})

test('the Host serves the local draw.io editor and exposes only its origin', async () => {
  const host = await readText('index.js')
  assert.match(host, /import \{ createServer \} from 'node:http'/)
  assert.match(host, /export function apply\(ctx\)/)
  assert.match(host, /export function createDrawioServer/)
  assert.match(host, /vendor\/drawio\//)
  assert.match(host, /127\.0\.0\.1/)
  assert.match(host, /webServer\.register/)
  assert.match(host, /path: DRAWIO_ROUTE/)
  assert.match(host, /content-security-policy/i)
  assert.match(host, /req\.method !== 'GET' && req\.method !== 'HEAD'/)
  assert.match(host, /fileFor\(/)
  assert.ok(!host.includes('embed.diagrams.net'), 'the Host never proxies the remote editor')
})

test('the Client registers Excalidraw first and lazily loads both local editors', async () => {
  const client = await readText('client.js')
  assert.match(client, /window\.__ModuleLoader__\.load\(/)
  assert.match(client, /id: 'dsh-drawing'/)
  assert.match(client, /factory\(require\)/)
  assert.match(client, /commandUi\.register/)
  assert.match(client, /sidebarRightTabs\.register/)
  assert.match(client, /sidebar\.right\.pane\.tab/)
  assert.match(client, /ctx\.inject\(\['sidebarRight', 'sidebarRightTabs'\]/)
  assert.equal(client.includes('shell.overlay'), false, 'the modal host is gone')
  assert.equal(client.includes('createPortal'), false, 'nothing is portalled')
  assert.equal(client.includes('<dialog'), false, 'no modal element remains')
  assert.equal(client.includes("COMMAND = 'draw'"), true)
  assert.equal(client.includes("TAB_KIND = 'drawing'"), true)
  assert.ok(!client.includes('COMMAND_ZH'))
  assert.ok(!client.includes("'conversation.view'"), 'the client never registers a conversation view')
  assert.ok(client.includes('commandUi.register'))

  // The inner tab bar and its Excalidraw default are local UI, not extra host tabs.
  for (const marker of [
    "role: 'tablist'", "role: 'tab'", "role: 'tabpanel'", 'tabs.label',
    'useState(DEFAULT_MODE)', 'mode.drawio', 'mode.excalidraw', "data-active",
  ]) {
    assert.ok(client.includes(marker), `client includes ${marker}`)
  }
  assert.equal(client.includes('mode.sketch'), false, 'the built-in sketch is no longer a tab')
  assert.equal(client.includes("id: 'sketch'"), false, 'the sketch mode was removed from the tab order')
  for (const marker of ['client.drawio.js', 'client.excalidraw.js', 'require.async(', 'ensureExcalidrawStyle']) {
    assert.ok(client.includes(marker), `client includes ${marker}`)
  }
  assert.equal(client.includes('embed.diagrams.net'), false, 'the remote draw.io URL is not used')

  // Shortcut labels are rendered on the sketch toolbar controls and its footer.
  for (const marker of ['dshdw-toolKey', 'dshdw-kbd', 'dshdw-actionKey', 'dshdw-swatchKey', 'dshdw-btnKey']) {
    assert.ok(client.includes(marker), `client includes ${marker}`)
  }
  assert.ok(client.includes('@container drawing (max-width: 480px)'))
  assert.ok(client.includes('container: drawing / inline-size'))
})

test('both lazy editor chunks use the DSH loader format and local assets', async () => {
  for (const [file, chunk, exportName] of [
    ['client.drawio.js', 'client.drawio.js', 'DrawioEditor'],
    ['client.excalidraw.js', 'client.excalidraw.js', 'ExcalidrawEditor'],
  ]) {
    const text = await readText(file)
    assert.match(text, /window\.__ModuleLoader__\.load\(/)
    assert.ok(text.includes("id: 'dsh-drawing'"))
    assert.ok(text.includes(`chunk: '${chunk}'`))
    assert.match(text, /factory\(require\)/)
    assert.ok(text.includes(exportName), `${file} exports ${exportName}`)
    const info = await stat(new URL(file, root))
    assert.ok(info.size > 1024, `${file} is a real chunk`)
  }
  const excalidraw = await readText('client.excalidraw.js')
  assert.ok((await stat(new URL('client.excalidraw.js', root))).size > 1024 * 1024)
  assert.equal(excalidraw.includes('./fonts/'), false, 'Excalidraw fonts are inlined')
  assert.equal(excalidraw.includes('__DSH_DRAWING_FALLBACK_FONT__'), true)
  assert.equal(excalidraw.includes('Xiaolai'), true, 'the CJK font fallback is explicit')
})

test('the vendored draw.io editor is present, pinned and free of server code', async () => {
  await access(new URL('vendor/drawio/index.html', root))
  await access(new URL('vendor/drawio/js/app.min.js', root))
  await access(new URL('vendor/drawio/LICENSE', root))
  await access(new URL('vendor/drawio/NOTICE', root))
  const version = await readText('vendor/drawio/VERSION')
  assert.match(version, /^version=31\.4\.5$/m)
  assert.match(version, /^upstreamLicense=Apache-2\.0$/m)
  assert.match(version, /^appMinSha256=[0-9a-f]{64}$/m)
  const html = await readText('vendor/drawio/index.html')
  assert.match(html, /<script src="js\/bootstrap\.js"><\/script>/)
  assert.equal(html.includes('src="https://'), false)
  await assert.rejects(access(new URL('vendor/drawio/service-worker.js', root)))
  await assert.rejects(access(new URL('vendor/drawio/WEB-INF/web.xml', root)))
})

test('both locales declare display metadata and the tab spellings', async () => {
  const zh = JSON.parse(await readText('locale/zh.json'))
  const en = JSON.parse(await readText('locale/en.json'))
  for (const [locale, meta] of [['zh', zh.meta], ['en', en.meta]]) {
    assert.equal(typeof meta.title, 'string', `${locale} has a title`)
    assert.ok(meta.title.length > 0)
    assert.equal(typeof meta.description, 'string', `${locale} has a description`)
    assert.ok(meta.description.length > 40, `${locale} description explains the feature`)
    assert.equal(meta.detail, undefined, `${locale} relies on the README fallback`)
  }
  assert.equal(zh.meta.title, '绘画')
  assert.ok(zh.meta.description.includes('/draw'))
  assert.ok(zh.meta.description.includes('绘画'))
  assert.ok(zh.meta.description.includes('draw.io'))
  assert.ok(zh.meta.description.includes('Excalidraw'))
  assert.ok(zh.meta.description.includes('加入消息'))
  assert.ok(zh.meta.description.includes('不会自动发送'))
  assert.ok(zh.meta.description.includes('右侧栏'))
  assert.ok(zh.meta.description.includes('本地'))
  assert.equal(en.meta.title, 'Drawing')
  assert.ok(en.meta.description.includes('/draw'))
  assert.ok(en.meta.description.includes('Add to message'))
  assert.ok(en.meta.description.includes('draw.io'))
  assert.ok(en.meta.description.includes('Excalidraw'))
})

test('the icon is a small self-contained 36×36 SVG', async () => {
  const svg = await readText('icon.svg')
  const info = await stat(new URL('icon.svg', root))
  assert.ok(info.size > 0)
  assert.ok(info.size < 256 * 1024, 'icon stays under the 256 KiB limit')
  assert.ok(svg.trimStart().startsWith('<svg'))
  assert.match(svg, /viewBox="0 0 36 36"/)
  assert.match(svg, /width="36" height="36"/)
  for (const forbidden of ['<script', '<style', '<image', '<foreignObject', '<text']) {
    assert.equal(svg.includes(forbidden), false, `icon omits ${forbidden}`)
  }
})

test('the README documents the tabs, local editors, attachment, and storage', async () => {
  const readme = await readText('README.md')
  for (const phrase of [
    '/draw', 'Drawing', 'draw.io', 'Excalidraw', 'right sidebar', 'Add to message',
    'localStorage', 'IndexedDB', 'not sent automatically', 'local', 'vendor',
    'npmjs.com/package/dsh-drawing', 'github.com/alen-hh/dsh-drawing',
    'npx @deepseek-ai/dsh plugin --profile web add dsh-drawing',
    'github:alen-hh/dsh-drawing',
  ]) {
    assert.ok(readme.includes(phrase), `README mentions ${phrase}`)
  }
  const readmeZh = await readText('README.zh.md')
  for (const phrase of [
    'draw.io', 'Excalidraw', '右侧栏', '加入消息', 'IndexedDB', '本地', 'vendor',
    'npmjs.com/package/dsh-drawing', 'github.com/alen-hh/dsh-drawing',
  ]) {
    assert.ok(readmeZh.includes(phrase), `README.zh mentions ${phrase}`)
  }
  await access(new URL('THIRD_PARTY_NOTICES.md', root))
})

test('declares the project license and ignores local build artifacts', async () => {
  const license = await readText('LICENSE')
  assert.match(license, /^MIT License/)
  assert.match(license, /Copyright \(c\) 2026 Alen Hu/)
  const ignore = await readText('.gitignore')
  assert.match(ignore, /^node_modules\/$/m)
  assert.match(ignore, /^\.build\/$/m)
})
