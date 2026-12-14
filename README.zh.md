[English](README.md) | [简体中文](README.zh.md)

[![npm 版本](https://img.shields.io/npm/v/dsh-drawing)](https://www.npmjs.com/package/dsh-drawing)
[![许可证：MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

# dsh-drawing：Excalidraw · draw.io

在会话输入框输入 `/draw`，或从 `/` 菜单的「指令」、「Commands」段选择【绘画】（菜单里这一行会像「询问 ask」一样在中文名后显示灰色 `draw` 别名），**在右侧栏打开绘画面板**，左边对话照常可用。面板顶部有两个 Tab：**Excalidraw（第一个，默认）和 draw.io**。两者都在本机运行，不需要在线绘图服务；完成后点右下角【加入消息】，把当前画布导出为 PNG 放进当前输入框的附件栏。**面板保持打开，图片不会自动发送**，也不会写入会话记录或产生模型消息。

原来的自由绘画模式不再出现在 Tab 中；它以前保存的数据仍留在本机，处理方式见「附件与本地存储」。

面板是宿主右侧栏里的一页，不是弹窗：它可以和文件、终端、浏览器等页面并存，可以分屏、拖成浮动面板，也可以用面板右上角的展示切换临时全屏。

## 入口

| 方式 | 行为 |
| --- | --- |
| 输入 `/draw` 回车 | 在右侧栏打开（已打开则聚焦）画布，默认显示 Excalidraw |
| `/` 菜单 → 指令 / Commands → 【绘画 draw】 | 同上 |
| 右侧栏顶部 **+** → guide（手画面板）→【绘画】卡片 | 同上；在该栏位里直接换成画布页 |

指令名是 `draw`，显示名是【绘画】/【Drawing】，灰色英文别名由宿主的指令菜单自动渲染。在新建会话、尚未发送第一条消息时也能用；只要有输入框即可。指令是客户端自有指令，不经过 Host 命令目录。

## 两个画布模式

顶部 Tab 顺序固定为 **Excalidraw、draw.io**：

| Tab | 编辑器 | 数据与运行方式 |
| --- | --- | --- |
| Excalidraw | 随插件打包的 Excalidraw 官方 React 组件 | 第一个且默认；首次打开画布时加载；不访问 CDN，编辑器字体和样式都在本地 |
| draw.io | 随插件打包的 draw.io Web 版静态编辑器 | 只能访问本机回环地址上的随包文件；不访问 diagrams.net，不需要账号 |

- 每次新打开画布都默认进入 Excalidraw；关闭后再打开也一样。上次选中的 Tab 不会保存。
- 同一个页面内切换 Tab 不会卸载编辑器：Excalidraw 的选区/缩放/撤销、draw.io 的编辑器状态都保留。应用内用 `/draw` 聚焦已经打开的页面时，只聚焦，不改当前 Tab。
- 暂时不用的模式会隐藏并失去键盘焦点，但保留在内存中；关闭整个画布页后才释放。
- 用鼠标点 Tab 会把焦点交给编辑器（Excalidraw 或 draw.io iframe）；键盘左右方向键切换时焦点留在 Tab 条。

### Excalidraw

Excalidraw 的官方组件以懒加载 chunk 的形式随插件发布。因为它是默认 Tab，每次打开画布页面都会加载这个 chunk；主插件启动时不会加载完整编辑器。样式和编辑所需字体随 chunk 内联，所有语言包和依赖都预先打包，不会从 CDN 拉取。

- 支持 Excalidraw 的核心白板能力：形状、箭头、自由画笔、文本、图片、撤销/重做、缩放等；编辑器使用浅色外观，语言跟随 DSH 的 `zh-CN` / `en`。
- 白底、网格等少量视图设置会和场景一起保存；选区、缩放、主题等临时状态不保存。关闭整个画布页后重新打开会恢复场景，但不恢复撤销栈；页内切换 Tab 会保留。
- 点【加入消息】导出白底 PNG，不含选择框和界面。
- 加载失败时显示错误和【重试】。编辑器的渲染异常被限制在 Excalidraw 这个 Tab 内，不会让整个右侧栏页面变空。
- 为了控制体积，chunk 没有打包 Excalidraw 的 Xiaolai 中文字体集；中文文本使用本机系统字体回退，仍可正常显示和导出。拉丁字体随 chunk 内联。

### draw.io

draw.io 使用从官方项目裁剪并随插件打包的 `vendor/drawio` 静态 Web 版（当前固定为 31.4.5）。插件 Host 半在第一次打开 draw.io 时启动一个只监听 `127.0.0.1` 的本地静态服务器，把一个随机端口上的浏览器 iframe 指向它；插件卸载时关闭。画布与编辑器之间只通过 iframe 的 embed 协议传递 XML 和操作，编辑器与 DSH 页面不同源，不能读取 DSH 的 DOM 或接口。

- 编辑器文件全部来自本机；不会加载在线形状库、云存储、插件市场或第三方脚本。画布 XML 只保存在本机浏览器。
- 支持多页；自动保存整份 XML，关闭重开后保留所有页。编辑器自带的 Save / Save and Exit / Exit 按钮被隐藏，保存由宿主负责。
- 点【加入消息】，导出的是当前页的白底 PNG，不带编辑器工具栏和网格。空白画布不会启用该按钮。
- 如果本地静态服务启动失败或加载超时，会显示错误和【重试】；重试会重建 iframe 并恢复最近一次本地 XML。失败不会覆盖已有内容。
- 本地服务只能从运行 DSH Host 的这台机器访问，因此该 Tab 仅在 DSH Desktop 或本机 `localhost` / `127.0.0.1` 页面中可用。通过其他地址访问 DSH 时，这个 Tab 会直接提示不可用；Excalidraw 不受影响。

## 附件与本地存储

- 两个模式的【加入消息】都会生成 PNG，经当前会话的草稿附件接口加入输入框。**面板不会关闭**；输入框正忙时不会加入并提示稍后重试。图片不会自动发送。
- 文件按模式命名：draw.io 为 `dsh-drawio-*.png`，Excalidraw 为 `dsh-excalidraw-*.png`。文件名只包含时间戳和模式。
- 两种编辑器都先按 2× 导出，超过 8 MiB 或长边超过 4096 px 时自动降采样；仍超出则报错，不会把超大图片加入输入框。
- draw.io XML 与 Excalidraw JSON（含内嵌图片文件）保存在浏览器 IndexedDB 数据库 `dsh-drawing` 的 `documents` 对象仓库中，键是 `[sessionId, 模式]`；两份数据互不影响。保存采用防抖加顺序写入，切换 Tab、页面隐藏和关闭时刷新最近值。
- 损坏的 draw.io/Excalidraw 文档不会被静默当作空文档覆盖：界面提示本地文档无法读取，原记录保留。IndexedDB 不可用或配额写满时，编辑仍在内存中继续，但底栏持续提示本机保存失败；【加入消息】不受影响。
- 右侧栏布局本身按会话保存（宿主行为），所以刷新后画布页面通常会回来；内部 Tab 回到默认的 Excalidraw，两个模式的内容从本地恢复。
- 旧版自由绘画模式不再出现在 Tab 中；它原先保存在浏览器 `localStorage` 的 `dsh-drawing:v1:<sessionId>` 数据不会被读取、覆盖或删除。
- 所有内容默认只在本机浏览器中；除非你把它加入消息并发送，否则不会离开本机。draw.io 的编辑器文件也只来自本机回环服务，不访问 diagrams.net。若输入框上传限制拒绝附件，附件栏会显示失败（宿主既有行为），画布内容仍保留。
- 删除会话或卸载插件不会主动清理浏览器里的绘制数据。

## 限制

- 两个编辑器的本地数据绑定当前浏览器源；换浏览器、换 profile 或清理站点数据不会同步。
- draw.io 的本地静态服务依赖 Host 进程与浏览器在同一台机器上，因此远程访问 DSH 时 draw.io Tab 不可用（会明确提示）；Excalidraw 仍可使用。
- 随包的 draw.io 静态编辑器是裁剪版本，不包含在线形状库、云盘集成、插件、service worker 或服务端导出；升级时需替换 `vendor/drawio` 并更新版本清单。当前固定为 31.4.5。
- Excalidraw 的 Xiaolai 中文字体集未打包，中文使用系统字体回退；每次打开画布页面都会从本机插件目录加载约 8.6 MiB 的 Excalidraw chunk。
- draw.io 和 Excalidraw 内部固定使用浅色、白底编辑器外观，与宿主的深色主题不联动；Tab 条、底栏和按钮仍跟随宿主主题。
- 两个模式都不进入 session log，不参与 fork/resume，不产生模型消息；Excalidraw 关闭页面后不恢复撤销栈。
- tab 标题是打开时捕获的文案：切换界面语言后，已经打开的 tab 仍显示打开时的标题。右侧栏服务不可用时，插件不注册任何入口（没有 `/draw` 命令、卡片或样式）。
- draw.io 的本地服务开关、Host 路由和静态站点需要 DSH 的 Web 服务可用；若它不可用，只有 draw.io Tab 失败，Excalidraw 仍可用。

## 开发与测试

```sh
cd dsh-drawing
npm install
npm run build          # 重新生成两个懒加载编辑器 chunk，并更新缓存版本标记
npm test               # Node 单元测试（含 Host 本地服务与清单检查）
node --check index.js
node --check client.js
```

源码位置：

- `index.js`：Host 半，启动本地 draw.io 静态服务并在 DSH WebServer 上提供 `/dsh-drawing/drawio` 地址发现路由。
- `client.js`：Tab 壳、共享附件与存储逻辑、draw.io/Excalidraw 面板；编辑器本体在 `src/` 中，通过 `scripts/build-editors.mjs` 打包。
- `client.drawio.js`、`client.excalidraw.js`：构建产物，随包提交；安装/启用插件不需要重新构建。
- `vendor/drawio/`：裁剪后的上游 draw.io 31.4.5 静态站点，来源与校验值见该目录的 `VERSION` 和 `NOTICE`。
- `THIRD_PARTY_NOTICES.md`：draw.io、`@drawio/react`、Excalidraw 及其依赖的许可说明。

编辑 `client.js` 或 `src/` 后，需要用 `npm run build` 更新 chunk；如果页面还在运行旧代码，刷新页面或重启 Desktop 应用。

## 安装

插件已发布到 npm：[`dsh-drawing`](https://www.npmjs.com/package/dsh-drawing)，源码和 issue 在 GitHub：[`alen-hh/dsh-drawing`](https://github.com/alen-hh/dsh-drawing)。

`dsh-drawing` 是一个 DSH bundle，不是业务项目中的普通 npm 依赖；单独执行 `npm install dsh-drawing` 不会把它注册到 DSH。请用 DSH CLI 或插件管理器安装到 profile。

### 从 npm 安装（推荐）

```sh
npx @deepseek-ai/dsh plugin --profile web add dsh-drawing
```

如果 `dsh` 已在 `PATH` 中，同一条命令为 `dsh plugin --profile web add dsh-drawing`。把 `web` 换成你要安装的 profile 名称（Desktop 应用请使用本机 Desktop profile 的名称）。npm 包已包含构建好的编辑器 chunk，安装时不需要再构建。

### 从 GitHub 安装

```sh
npx @deepseek-ai/dsh plugin --profile web add github:alen-hh/dsh-drawing
```

### 从本地目录安装

```sh
npx @deepseek-ai/dsh plugin --profile web add /path/to/dsh-drawing
```

也可以使用 DSH 的 **设置 → 插件 → 添加插件** 选择本地目录。

安装后，用 `/draw` 或右侧栏的【绘画】引导卡片打开画布。首次安装或升级 Host 半之后，可能需要刷新页面或重启 DSH 才能看到新版本。

## 许可证

插件自己的代码使用 [MIT License](LICENSE)。随包的第三方组件保留各自许可证：draw.io 为 Apache-2.0，Excalidraw 为 MIT，字体和依赖的许可声明见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) 和 `vendor/drawio/NOTICE`。「draw.io」是注册商标，本项目与 draw.io Ltd 没有关联。
