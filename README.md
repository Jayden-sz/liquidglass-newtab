# LiquidGlass NewTab

接管 Edge / Chrome 新标签页的 Manifest V3 扩展：顶部是搜索栏，下方是可自由摆放的玻璃卡片，背景可以换成图片、视频或动态场景；所有设置与数据只保存在本机。

纯本地运行，不需要账号，也没有后端服务。配置、壁纸、音乐和历史都留在当前浏览器里。

![主界面](docs/screenshots/home.jpg)

## 功能亮点

### 灵动岛搜索

搜索栏固定在页面顶部，默认是一枚安静的胶囊。点击、按 `/` 或把鼠标移上去都会展开；点击外部、失焦或按 `Esc` 会收起。联想面板浮在页面上方，不会把搜索栏顶下去；输入为空时按回车会直接打开当前搜索引擎首页。

- 内置 Bing、Google、百度、DuckDuckGo、哔哩哔哩，也可以添加自定义搜索模板（用 `%s` 表示关键词）。
- 支持多站同搜：一次回车同时打开最多 4 个站点。
- 支持 7 个 AI 目标（DeepSeek、豆包、豆包工作、文心一言、腾讯元宝、Kimi、千问），授权后自动把问题或图片带过去；带图片时会等附件上传稳定后再提交提示词（DeepSeek 默认等待 5 秒）。
- 也支持 Google Lens 与百度识图以图搜图；搜索词与图片不会写进本地历史。

### 液态玻璃卡片

卡片固定搜索栏下方，在 12 列栅格上自由摆布，拖拽或键盘微调都能按 8px 网格对齐。卡片边框可以切换为玻璃或关闭，让文字直接落在背景上；每张卡片还可单独选择字体颜色。

- 内置 33 张卡片，首次使用只展示时钟，其余卡片可在「编辑卡片」里按需开启，最多分 3 页。
- 覆盖时钟、世界时钟、天气、日历、倒计时、待办、便签、习惯、呼吸、专注时钟、进度、音乐播放器、快捷启动、最近下载、最近标签、书签、相框、DeepSeek 余额、B 站（热门 / 历史 / 收藏 / 稍后再看）、密码生成、动作按钮等。
- 编辑模式下可以拖动卡片、拖角缩放（`Shift` 锁定比例）、方向键微调、双击复位；每张卡片的专属选项收在「更多详细设置」里。
- 手动摆放过的卡片会固定位置与尺寸，刷新页面或改变窗口大小都不会被自动排版挪走；自动卡片只有在超出当前页容量时才按顺序顺移到下一页。当前页没有可见卡片时，会自动落到最近有卡片的一页，避免出现空白画布。
- 背景图片与视频启动图按容器等比裁切铺满，窗口缩放后保持完整覆盖。

![设置页面](docs/screenshots/settings.jpg)

### 音乐播放器

- 音乐卡支持导入本地音频与视频（MP3 / FLAC / WAV / M4A / OGG / OPUS 等），视频会用画面当封面、声音照常播放。
- 舞台、黑胶、迷你三种播放器样式；封面、进度、播放状态、实时频谱和播放列表弹层统一调整了排版与动效。
- 支持顺序、随机、倒序、单曲循环；手动切歌与长曲结束前自动切歌会按等功率曲线做渐入淡出过渡（最长 6 秒）。
- Music 字母旁的音阶会实时读取当前音频的频谱起伏；播放列表里可以切歌、改封面、删单曲或清空曲库。
- 主界面按空格暂停 / 继续播放（没有音乐卡或曲库为空时保留页面原本的空格行为）。
- 开启视频壁纸声音时，可以在背景设置里打开「播放音乐时静音壁纸」：音乐开始播放会自动静音壁纸，暂停或停止后恢复。

### 背景与壁纸

- **内置夜景**：深墨底色搭配漂移光团、极光带与细颗粒。
- **图片**：上传图片壁纸（自动压缩并居中裁切铺满）；也可以使用动态视频壁纸（见下）。
- **动态视频**：支持最多 3 段 MP4 / WebM / MOV 视频壁纸（单段不超过 120MB），可以开启声音；切到其他标签页时自动静音，回来后恢复原开关；音乐播放时按开关自动静音，避免两路声音叠在一起。
- **图片启动 · 视频续接**：在「背景 → 视频」里开启后，浏览器启动时先显示静态启动图，等待 5 / 10 / 15 / 30 秒再加载并播放视频，减少启动时的资源占用。启动图可以上传自己的图片，也可以直接从当前视频的开头、25%、中间、75%、末尾快速取一帧。
- 壁纸库支持昼夜自动切换，背景亮度变化后会自适应调整玻璃强度、暗化与文字对比度。

![单卡详细设置](docs/screenshots/card-settings.jpg)

### 空间、主题与专注

- Work / Study / Night 三个空间各自保存背景、强调色和卡片组合，按 `[` / `]` 切换。
- 提供 Default、Gold Noir、Paper、Graphite、Frost 五套主题，以及 Minimal / Study / Developer / Media 四套布局配方；应用配方前可以先预览改动。
- `F` 进入 Zen 专注，只保留搜索、时钟、专注和待办；`Esc` 退出。
- 专注时钟支持自定义时长，时间到用全屏特效提醒；提醒与动作按钮也可按自己的习惯配置。

### 命令面板与撤销

按 `Ctrl/Cmd + K` 打开命令面板，模糊查找卡片、设置项、动作、书签和最近标签，也可以用 `1–9` 快速打开当前页前 9 张卡片。

容易误触的操作（重置布局、清空历史、取消快捷前往、导入覆盖等）都会先弹确认框；布局与设置改动支持 30 步撤销 / 重做（`Ctrl+Z` / `Ctrl+Shift+Z`）。

### 快捷启动与本地数据

- 快捷启动支持网站、文件夹分组、本地文件与文件夹；可抓取网站图标并转换成透明底灰白线稿 SVG。
- 支持导出 / 导入完整数据包（带 SHA-256 校验与资产清单）、单空间 JSON、主题 JSON 和布局配方。
- 界面支持简体中文与 English，可在设置中即时切换（部分页面仍为中文）。
- 应用默认不包含任何个人快捷入口、历史、书签、密钥或本地文件路径。

### 检查更新

设置 →「隐私与关于」→「检查更新」会访问 GitHub 上的最新发布信息：

- 有新版本时显示版本号，并提供「下载新版本」（优先 `dist.zip`）与「查看发布页」入口。
- 没有新版本时提示当前已是最新版本。
- 网络不可用或 GitHub 限流时给出失败原因，可稍后重试；检查过程只读取公开的版本与发布地址，不发送任何本地数据。

## 支持范围

| 项目 | 支持范围 | 说明 |
| --- | --- | --- |
| 浏览器 | Chromium 内核 120+（Edge / Chrome 等） | 不支持 Firefox / Safari |
| 系统 | Windows / macOS / Linux 桌面版 | 不面向移动端浏览器 |
| 分辨率 | 1280×720 – 3840×2160 | 窄屏自动改为堆叠布局 |
| 页面缩放 | 80% – 150% | 超出范围可能触发窄屏布局 |

首次打开会出现一次权限说明，内容直接来自权限台账。低版本 Chromium 会检测能力并在设置页给出状态。

## 安装

1. 地址栏打开 `edge://extensions`（Chrome 为 `chrome://extensions`）。
2. 打开「开发人员模式」。
3. 点击「加载解压缩的扩展」，选择本目录下的 **`dist/`**。
4. 新开一个标签页即可看到新界面。若没有生效，参考下方「排查」。

不想自己构建，也可以在 Releases 页面下载 `v2.1.3` 的 `dist.zip`，解压后直接加载里面的 `dist/` 文件夹。

## 从源码构建

```bash
npm install
npm run dev        # 本地调试（http://localhost:5178/newtab.html）
npm run build      # 校验权限台账 + 类型检查 + 构建到 dist/
npm run typecheck
npm run lint
npm run audit:contrast
npm run test:unit  # 版本比较、更新检查与布局算法单元测试
npm run test:e2e   # 需先 build，会驱动本机 Edge 运行回归
```

构建产物是纯本地静态资源，JS / CSS 都打包在扩展内，不含 CDN 和在线字体，断网可用。

构建前会运行 `tools/verify-permissions.mjs`，校验 `manifest.json`、`permissions-ledger.json`、`_locales`、README 权限区块和许可证文件是否一致。

## 权限与网络

下面这段由 `permissions-ledger.json` 生成，设置页隐私区、首次打开时的权限说明和构建校验读取的是同一份数据。

<!-- LEDGER:START -->
### 默认权限（安装时申请）

| 权限 | 说明 |
| --- | --- |
| `storage` | 保存设置、布局、便签、待办、提醒、壁纸元数据、音乐列表元信息与加密搜索历史。 |
| `unlimitedStorage` | 保存多张背景图与多段视频壁纸的元数据与 IndexedDB Blob，避免配额受限导致配置写不进去。 |
| `favicon` | 快捷启动通过浏览器内置 _favicon 接口读取站点图标，不访问其它站点、不联网抓取。 |

### 可选权限（使用时才申请，可拒绝）

| 权限 | 用途 | 拒绝后 |
| --- | --- | --- |
| `geolocation` | 天气卡按当前经纬度取实时天气，只在用户点「允许定位」后申请。 | 拒绝后仍按设置里的城市名查询天气，精度到市级。 |
| `downloads` | 最近下载卡读取浏览器下载记录、打开文件与下载文件夹。 | 拒绝后卡片显示降级说明与「授权读取」按钮，其它卡片不受影响。 |
| `tabs` | 最近标签卡读取标签页标题与网址（打开新标签页本身不需要此权限）。 | 拒绝后无法列出最近标签，卡片提供授权入口；搜索与多站同搜照常打开标签页。 |
| `bookmarks` | 书签卡读取浏览器书签栏与其它书签，只读不改。 | 拒绝后书签卡显示降级说明与「授权读取」按钮。 |
| `topSites` | 常去网站卡读取浏览器统计的常访问站点。 | 拒绝后卡片用一组默认站点兜底，并提供授权入口。 |
| `scripting` | 按需注册 ai-bridge.js，把提示词与图片填进已授权的 AI 对话页并触发发送；不读取会话内容。 设置页默认不再列出 10 个 AI 站点的常驻内容脚本（改为 optional_host_permissions + 动态注册），换来安装时更少的默认权限提示；代价是新增这一项可选权限，只在用户第一次用 AI 搜索时与对应站点一起申请。 | 拒绝后仍会打开对应 AI 站点，但不会自动填词；卡片、搜索与多站同搜的网页引擎不受影响。 |

### 默认主机权限（安装时申请）

| 主机 | 服务 | 用途 |
| --- | --- | --- |
| `https://api.open-meteo.com/*` | Open-Meteo 天气 | 天气卡逐小时 / 7 日预报（只发送经纬度）。 |
| `https://geocoding-api.open-meteo.com/*` | Open-Meteo 地名检索 | 把设置里的城市名解析成经纬度。 |
| `https://api.bigdatacloud.net/*` | BigDataCloud 逆地理 | 把定位得到的经纬度转成城市 / 街区名。 |
| `https://api.bilibili.com/*` | 哔哩哔哩 | B 站卡的热门、稍后再看、历史与收藏夹数据（使用站点自身的登录态 cookie）。 |
| `https://api.deepseek.com/*` | DeepSeek 余额 | 仅在 DeepSeek 卡填写 API Key 后读取余额；未填写时不显示余额、不生成模拟数据。 |

### 可选主机权限（首次使用对应功能时申请）

| 主机 | 服务 | 分组 | 用途 |
| --- | --- | --- | --- |
| `https://chat.deepseek.com/*` | DeepSeek 网页对话 | ai | AI 搜索打开新会话并填入提示词。 |
| `https://www.doubao.com/*` | 豆包对话 / 工作模式 | ai | AI 搜索打开新会话并填入提示词。 |
| `https://yiyan.baidu.com/*` | 文心一言 | ai | AI 搜索打开新会话并填入提示词。 |
| `https://yuanbao.tencent.com/*` | 腾讯元宝 | ai | AI 搜索打开新会话并填入提示词。 |
| `https://www.kimi.com/*` | Kimi | ai | AI 搜索打开新会话并填入提示词。 |
| `https://kimi.com/*` | Kimi（跳转域） | ai | Kimi 站点跳转后的同源页面。 |
| `https://kimi.moonshot.cn/*` | Kimi（旧域） | ai | Kimi 旧域名跳转。 |
| `https://www.qianwen.com/*` | 通义千问 | ai | AI 搜索打开新会话并填入提示词。 |
| `https://qianwen.com/*` | 通义千问（跳转域） | ai | 千问站点跳转后的同源页面。 |
| `https://tongyi.aliyun.com/*` | 通义千问（旧域） | ai | 通义旧域名跳转。 |
| `https://lens.google.com/*` | Google Lens | image | 以图搜图上传图片并打开结果页，首次使用时申请。 |
| `https://www.google.com/*` | Google 结果页 | image | Google Lens 在上传后跳转到 google.com 显示结果时使用。 |
| `https://graph.baidu.com/*` | 百度识图 | image | 以图搜图上传图片并打开结果页，首次使用时申请。 |

### 内容脚本（动态注册）

- 脚本：`ai-bridge.js`，`document_start`，注册 id `lg-ai-bridge`，方式：`dynamic`，依赖可选权限 `scripting`。
- 注入站点（10 个，均在可选主机权限内）：`https://chat.deepseek.com/*`、`https://www.doubao.com/*`、`https://yiyan.baidu.com/*`、`https://yuanbao.tencent.com/*`、`https://www.kimi.com/*`、`https://kimi.com/*`、`https://kimi.moonshot.cn/*`、`https://www.qianwen.com/*`、`https://qianwen.com/*`、`https://tongyi.aliyun.com/*`
- 用途：仅在用户授权的 AI 站点注入 ai-bridge.js：读取一次性待发送记录，填入提示词 / 图片并触发发送，不读取会话内容。
- 取舍：原本 10 个 AI 站点是安装即生效的静态 content script；现在改为 optional_host_permissions 按需授权 + chrome.scripting 动态注册。默认权限少了 10 个常驻站点，代价是新增可选权限 scripting（只在使用 AI 搜索时申请）。

### 网络端点

| 端点 | 服务 | 路径 | 何时请求 | 发送内容 |
| --- | --- | --- | --- | --- |
| `https://api.open-meteo.com` | Open-Meteo 天气 | `/v1/forecast` | 天气卡加载时与每 15 分钟刷新 | 经纬度（不含设备标识） |
| `https://geocoding-api.open-meteo.com` | Open-Meteo 地名检索 | `/v1/search` | 未定位或用户手动应用城市名时 | 城市名关键词 |
| `https://api.bigdatacloud.net` | BigDataCloud 逆地理 | `/data/reverse-geocode-client` | 定位成功后回填地名时 | 经纬度 |
| `https://api.bilibili.com` | 哔哩哔哩 | `/x/web-interface/* · /x/v2/history/toview · /x/v3/fav/*` | B 站卡刷新与切换热门 / 稍后再看 / 历史 / 收藏 | 站点自身 cookie 与请求参数 |
| `https://api.deepseek.com` | DeepSeek 余额 | `/user/balance` | 仅已填写 API Key 时 | Bearer API Key（只存本机） |
| `https://chat.deepseek.com` | DeepSeek 网页对话 | `/` | 用户发起 AI 搜索并授权后打开 | 一次性待发送的提示词 / 图片（本机传递，不经过扩展服务器） |
| `https://www.doubao.com` | 豆包对话 / 工作模式 | `/chat/` | 用户发起 AI 搜索并授权后打开 | 同上 |
| `https://yiyan.baidu.com` | 文心一言 | `/` | 用户发起 AI 搜索并授权后打开 | 同上 |
| `https://yuanbao.tencent.com` | 腾讯元宝 | `/` | 用户发起 AI 搜索并授权后打开 | 同上 |
| `https://www.kimi.com` | Kimi | `/` | 用户发起 AI 搜索并授权后打开 | 同上 |
| `https://kimi.com` | Kimi（跳转域） | `/` | Kimi 跳转 | 同上 |
| `https://kimi.moonshot.cn` | Kimi（旧域） | `/` | Kimi 旧域跳转 | 同上 |
| `https://www.qianwen.com` | 通义千问 | `/` | 用户发起 AI 搜索并授权后打开 | 同上 |
| `https://qianwen.com` | 通义千问（跳转域） | `/` | 千问跳转 | 同上 |
| `https://tongyi.aliyun.com` | 通义千问（旧域） | `/` | 通义旧域跳转 | 同上 |
| `https://lens.google.com` | Google Lens | `/upload` | 用户以图搜图选择 Google Lens 并授权后 | 用户主动选择的图片 |
| `https://www.google.com` | Google 结果页 | `/search · /url` | Google Lens 跳转结果页时只在浏览器打开 | 无扩展主动请求 |
| `https://graph.baidu.com` | 百度识图 | `/upload` | 用户以图搜图选择百度识图并授权后 | 用户主动选择的图片 |

### 本地存储位置

| 位置 | 键 / 仓库 | 内容 |
| --- | --- | --- |
| `chrome.storage.local` | `lg.settings.v1` | 设置、布局、单卡设置、便签、待办、倒计时、习惯、壁纸元数据与背景图 dataURL、天气坐标、DeepSeek Key、快捷入口 |
| `chrome.storage.local` | `lg.desk.v1` | 提醒规则、喝水 / 心情 / 纪念日 / 动作按钮、每日一言与每日一词偏移、专注记录 |
| `chrome.storage.local` | `lg.music.v1` | 本地音乐列表元信息（名称、时长、播放模式、封面缩略图等） |
| `chrome.storage.local` | `lg.history.cipher`、`lg.history.key` | 搜索历史密文（AES-GCM）与同存本机的密钥（静态保护，不防本机取密） |
| `chrome.storage.local` | `lg.aiPending.*` | AI 搜索的一次性待发送记录（读取或 5 分钟后清除） |
| `IndexedDB · liquidglass-media` | `backgrounds` | 视频壁纸 Blob（最多 3 段） |
| `IndexedDB · liquidglass-music` | `tracks`、`covers` | 本地上传的音乐 / 视频文件 Blob 与封面 |
| `IndexedDB · liquidglass-local` | `entries` | 用户主动添加的本地文件 / 文件夹句柄与文件快照 |

> 以上清单由 `permissions-ledger.json` 生成（`node tools/render-ledger.mjs`），构建前由 `tools/verify-permissions.mjs` 校验与 manifest 一致；设置页与首装欢迎层渲染的是同一份台账。
<!-- LEDGER:END -->

「检查更新」是唯一不在上表主机权限内的请求：只在用户点击时由扩展页面直接访问 `https://api.github.com/repos/Jayden-sz/liquidglass-newtab/releases/latest`，读取最新版本号、发布页与下载地址，不申请额外主机权限，也不会上传任何本地数据。

## 隐私与本地存储

- 配置、布局、便签、待办、音乐元数据与加密后的历史密文保存在 `chrome.storage.local`。
- 视频壁纸、音乐音轨与封面、本地文件条目 Blob 保存在 IndexedDB，不上传、不同步。
- 搜索历史使用 AES-GCM 加密，属于静态保护：它能避免直接翻看存储就看到明文搜索词，但不能阻止能在本机运行脚本并读取扩展存储的人。
- 定位、下载、标签页、书签、常去网站、脚本注入与 AI / 识图站点都按需申请权限；拒绝后对应卡片显示降级提示，搜索等核心功能不受影响。
- 最近下载卡只在本地读取下载记录，不写入历史。

## DeepSeek 余额卡

- 未填写 API Key 时，余额直接显示 **「未填写」**，不会生成模拟余额或进度条。
- 填写 API Key 后，卡片请求 `GET https://api.deepseek.com/user/balance`（`Authorization: Bearer <key>`），展示真实余额、可用状态与赠送占比。Key 只保存在本机。
- 官方没有 Token 用量查询接口，因此不显示「已用 / 总量」。
- 可以在单卡设置中测试连接、清除或更换 Key。

## 快捷键

| 按键 | 作用 |
| --- | --- |
| `/` | 聚焦搜索栏 |
| 空格 | 暂停 / 继续播放音乐（有音乐卡且曲库不为空时） |
| `↑` / `↓`、`Enter`、`Esc` | 在搜索联想中选择或收起 |
| `[` / `]` | 在 Work / Study / Night 空间之间切换 |
| `F` / `Esc` | 进入或退出 Zen 专注 |
| `Ctrl/Cmd + K` | 打开命令面板 |
| `Ctrl/Cmd + Z` / `Ctrl/Cmd + Shift + Z` | 撤销 / 重做 |
| `Alt + N` | 便签新建 |
| 方向键、`Shift`、`Esc` | 编辑卡片时微调、锁比例、退出编辑 |

## 目录结构

```text
liquidglass-newtab/
├── public/
│   ├── manifest.json          权限与入口
│   ├── _locales/              中文 / 英文扩展名与描述
│   ├── ai-bridge.js           AI 站点内按需注入的填词脚本
│   └── icons/                 扩展与搜索引擎图标
├── src/
│   ├── components/            背景、卡片、搜索、设置、隐私面板等
│   ├── hooks/                 时间、媒体查询、弹簧动效、窗口焦点
│   ├── i18n/                  中英文字典与翻译函数
│   ├── lib/                   存储、天气、B 站、图片/视频、SVG 追踪等
│   ├── store/                 设置、布局、便签、音乐、桌面状态
│   ├── styles/                设计令牌、玻璃材质与背景动效
│   ├── widgets/               卡片组件与注册表
│   └── App.tsx / main.tsx
├── tools/                     权限校验、台账渲染、对比度检查
├── docs/                      自定义卡片说明与截图
├── permissions-ledger.json    权限、主机、脚本与存储台账
├── LICENSE                    MIT
└── THIRD_PARTY_NOTICES.md     第三方依赖声明
```

## 二次开发

- **新增卡片**：在 `src/widgets/registry.tsx` 注册，组件放在 `src/widgets/` 或 `src/widgets/custom/`，步骤见 [`docs/custom-widgets.md`](docs/custom-widgets.md)。
- **界面文案**：统一放在 `src/i18n/zh-CN.ts` 与 `src/i18n/en-US.ts`，使用 `t()` / `useT()` 读取。
- **权限变更**：同步修改 `permissions-ledger.json` 与 `manifest.json`，再运行 `node tools/render-ledger.mjs` 更新 README 权限区块。

## 排查

| 现象 | 处理 |
| --- | --- |
| 新标签页仍是原生页面 | 确认扩展已启用；若 `edge://newtab` 被企业策略接管，检查 `edge://policy` |
| 白屏或只有背景 | 在扩展页打开「检查视图 → 错误」，通常是 `dist` 资源缺失，重新构建并加载 |
| 天气一直转圈 | 定位被拒绝时使用设置里的城市兜底；网络拦截 `open-meteo` 时也会失败 |
| 卡片提示需要授权 | 点击卡片里的「允许」，或到设置 →「隐私与权限」逐项管理 |
| 卡片位置乱了 | 设置 → 编辑卡片 → 重置布局（会先确认） |
| 卡片拖不动 | 需要先在设置里开启「编辑卡片」 |
| 视频没有声音 | 在设置里打开「视频播放声音」，若被浏览器拦截，点一下页面即可恢复 |
| 改了样式没变化 | 重新 `npm run build`，在扩展页点击「重新加载」，再关掉已打开的旧标签页 |

## 已知限制

- 无痕窗口默认不加载扩展，新标签页会退回原生页面。
- 企业策略锁定新标签页时，扩展无法覆盖该策略。
- 4K 下背景图会按 2560 长边压缩，放大后有轻微软化。
- B 站「历史 / 收藏 / 稍后再看」需要浏览器已登录 B 站。
- 部分界面目前仅提供中文。

## 设计参考

视觉上参考了 macOS Vibrancy、Glassmorphism 与 Apple 风格的层级、圆角和克制用色，也参考了 `saicaca/fuwari`、`guanmo-ai/ui-moments` 的卡片排版思路；未复制第三方代码。

## 许可证

本项目以 **MIT License** 发布，版权归 **云绵 lwx** 所有，详见 [`LICENSE`](LICENSE)。

随扩展打包的第三方依赖（React、React DOM、framer-motion、zustand 等）许可证与声明见 [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md)。`permissions-ledger.json` 的 `license` 字段与上述文件保持一致，并由构建脚本校验。