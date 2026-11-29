# Inkbrush 使用手册

[English](manual.md) | **简体中文**

[astro-inkbrush](../README.zh-CN.md) 的部署与使用参考——每个功能怎么用、每个
配置项什么意思、登录方式怎么配、分享网关的接口契约、生产部署的正确姿势。
定位与三处接入见 [README](../README.zh-CN.md)。

- [快速开始](#快速开始)
- [功能导览](#功能导览)
- [界面语言](#界面语言)
- [配置](#配置inkbrushconfigts)
- [登录方式与会话](#登录方式与会话)
- [身份注册表与成员管理](#身份注册表与成员管理)
- [分享与网关契约](#分享与网关契约)
- [@提及](#提及)
- [双链](#双链)
- [API 参考](#api-参考apiwiki)
- [架构与磁盘状态](#架构与磁盘状态)
- [生产部署](#生产部署)

## 快速开始

```bash
WIKI=1 astro dev      # 编辑模式——CMS 激活
astro build           # 阅读模式——产物与从未装过本包的站点逐字节一致
```

打开任意笔记页,从账号 chip 登录(右上角,或站点摆放的
`[data-inkbrush-slot="account"]` 槽位)。没有配置文件时,唯一的登录方式是
**本地快速登录**(任意昵称+邮箱,无口令)——本机用合适,对外可达的部署绝不能开。

开哪些功能(登录方式、Obsidian 收件箱、autocommit……)由站点根的
`inkbrush.config.ts` 按机器决定,见[配置](#配置inkbrushconfigts)。

CMS 对你的 Markdown 管线的了解来自集成调用本身。只写 `inkbrush()` 时它只用
方言渲染;把站点自己的插件和「笔记 id → URL」规则传进去,编辑器预览、保存
校验和 AI 关卡就会和你的页面渲染得一模一样:

```ts
integrations: [inkbrush({
  markdown: { remarkPlugins, rehypePlugins, urlFor: (id) => `/notes/${id}/` },
})],
```

管线里常有只对整篇成立的插件——标题编号和它的 `§` 交叉引用、阅读时长。
预览渲染的是单个块,这些插件不进 `remarkPlugins` / `rehypePlugins`;把完整的
页面管线写成 `markdown.page: { remarkPlugins, rehypePlugins }`,所有整篇关卡
(手动保存、AI 任务、收件箱导入)就用它编译——指向一个没有编号的标题的交叉
引用在保存时就被拒绝,而不是把页面弄坏。

站点若还给 `markdownProcessor` 传了守门(guard)或 remark-rehype 选项,
把同样的值也传进来(`markdown.guard`、`markdown.remarkRehype`),保存关卡
就跑同一套。站点的内容集合 schema 以 `markdown.frontmatter` 传入——
`astro/zod` 的 schema 原样可用,任何 [Standard Schema](https://standardschema.dev)
也行——此后构建会拒绝的 frontmatter(缺必填字段、列表超出上限)保存时就被
拒绝,编辑器里点名是哪个字段。同一份 schema 也能在内容仓的 CI 里先于构建跑:
`check-content.mjs --frontmatter <模块>` 从一个导出 schema、或导出工厂
`({ z }) => schema`(以 Astro 自带的 zod 调用)的模块加载它,所以放在内容仓
笔记旁边的 schema 模块不需要任何依赖。

CMS 有三项后台任务:收件箱导入、分享跟随重发、分享快照的后台构建。站点若有
多个进程同时用同一个 `.wiki/` 提供服务——滚动发布时新旧两个实例会同时在线
一阵——就指定由哪一个来跑:

```ts
inkbrush({ markdown, onDuty: () => isOnDuty() })
```

每项任务每次执行前问一次 `onDuty()`,答 false 就跳过这一次;判定函数抛错按
false 算。请求触发的事(手动导入、建分享、手动重发)落在哪个进程就在哪个进程
做。不传这个选项时每个进程都当班——也就是单实例的情形。

集成只在 `astro dev` 下运行;其他命令下只打一行警告、什么都不做。WIKI 模式
还会关掉 Astro 的 dev 工具条(编辑者不需要开发仪表),但保留错误浮层——
内容写坏时,它就是编辑者的报错界面。

## 功能导览

### 原地块编辑(✎)

悬停任意块,点 ✎:渲染好的块原地换成 CodeMirror 编辑器,直接改这个块的 MDX
源码;服务端实时渲染预览(350 毫秒去抖;JSX 组件块没有独立预览,会明说)、
`[[` 自动补全(只列本篇所属语种的页面,按该语种里链接的写法给出 id、标题、
品牌名、别名;输入其他语种前缀如 `[[de/` 才列那个语种)、`@` 成员补全(身份注册表
开启时,见 [@提及](#提及))、⌘/Ctrl+Enter 保存、Esc 取消。每次保存过两道关:

- **乐观锁**——编辑请求带着块内容的哈希;期间别人改过就拒绝保存(409),
  提示刷新重试。
- **整文件 MDX 编译**——服务端把整篇笔记连同这次改动完整编译一遍;语法错误
  直接拒绝(422),坏文件根本落不了盘。

保存成功后 Astro 内容热更新自动刷新页面,滚动位置原地保留。

**页面元信息(frontmatter)** 同样就地改:rehype-wiki-blocks 把它锚到布局里
标了 `[data-inkbrush-slot="frontmatter"]` 的那个元素——页头、元信息条,凡是
从 frontmatter 渲染标题、描述、标签的地方——悬停它就出现 ✎,改的是整个
YAML 块。槽位是必需的(没标就没有这个块:从页面上猜一个标题,很可能本身
已是正文块)。YAML 没有预览(保存后页头随页面重绘),保存关卡要求它能解析。
这里不提供 ✦。

「块」就是笔记 Markdown 的顶层单元——段落、标题、列表、表格、代码围栏、独立
公式、callout、组件。两种块在渲染出来的位置编辑,而不是在书写的位置:
**脚注定义**自成一块,悬停页脚脚注列表里的那一条即可编辑(预览显示定义正文,
前面带 `[^标签]`);`.md` 笔记里的**裸 HTML 块**从它渲染出的元素上编辑(MDX
里它是组件块)。组件块按源码编辑,没有预览。内容仓 CI 会核对每篇笔记的块
地图(`check-content`:行号戳格式正确、互不重叠、覆盖每一个块)。

### AI 协作(✦)

需要跑 dev server 的机器上装有 [`claude` CLI](https://claude.com/claude-code)
(可经 `claude.bin` / `claude.model` 配置)。三个入口,进度全部实时流式展示:

- **改一个块**——悬停 ✦,选快捷指令(润色 / 更严谨 / 精简 / 修公式)或自己
  写要求;Claude 在笔记的工作副本里改这个块,结果和人工保存一样先过校验、
  再入修订账。任务在服务端执行,关掉页面也照跑。超时 300 秒。
- **就笔记提问**——右下角浮钮拉出对话面板;Claude 在工作副本里读源文件作答,
  数学照常渲染。追问延续同一场对话,刷新页面不丢。超时 300 秒。
- **整篇翻译**——[语言表](#contentlocales)里每种还没有的语言各一个按钮。
  不是逐句直译:提示词让 Claude 以作者身份用目标语言重写整篇,并守死一串
  不变量(锚点、公式结构、代码逻辑、组件 props 不动;人读的文字都翻译——
  包括公式里的文字)。目标语言已存在时拒绝(409)。超时 30 分钟。
  写作原则、不变量、写法规则与自检整套导出为 `astro-inkbrush/translation-contract`
  (`translationContract({ targetLang, rules })`),CMS 之外的翻译者(后台同步服务、
  批量任务)用同一份契约约束自己的输出。

每个任务都在一份**临时工作副本**里跑:一个临时目录,只装这篇笔记所在目录的
拷贝,外加 `claude.companions` 为这篇笔记点名的文件(比如它挂载的 demo 模块)。
CLI 的工作目录就是这份副本,文件工具被权限规则限制在副本内(编辑类任务
`Read`、`Edit`、`Write`、`MultiEdit` 只对 `./**`;问答只有 `Read`),
`Bash`、`Grep`、`Glob`、`WebSearch`、`WebFetch`、`NotebookEdit` 和子代理一律
禁用,环境变量按白名单给——部署密钥到不了子进程。任务结束后把副本和开工时
的快照做对比;每个改动过的 Markdown 文件都要过和人工保存相同的构建关
(方言、守门、你的插件、MDX),而任务进行中被人手工改过的文件会让整批改动
作废——手工编辑永远赢。全过了才把改动(伴随文件也在内)写进项目、入账、
并在开了 `autocommit` 时提交。站点自己的写作规范通过 `claude.rules` 进入
每一条提示词。

### 修订史与回滚(⟲)

每次内容变更——人工、Claude、翻译、收件箱导入、回滚——都往账本里追加一条
带唯一 id 的记录(谁、何时、哪些行、改前改后、经何途径)。⟲ 列出当前块的
记录(按行号重叠或内容精确匹配找回),带可展开的改前/改后对照和一键回滚;
要撤销的内容已不在记录的位置(被后续修改覆盖,或同样文字出现在多处、
无法唯一定位)时拒绝(409),不瞎猜。整文件的记录——导入、翻译、AI 的
伴随文件改动——列为只读的审计行:撤销它们是 git 的活。

### 评论区

每篇笔记页尾的评论区(挂进 `[data-inkbrush-slot="comments"]`,没有槽位则
回退找 `.note-main .col` 容器)。Markdown + `$…$` 数学 + 代码块;服务端过
消毒器渲染(GitHub 规则集,外加数学类名;评论渲染数学但不解析双链——
评论不能凭空铸造站内链接);单条上限一万字;
只能删自己的评论。以 NDJSON 平文件存放——没有数据库。

### Obsidian 收件箱

把 `inbox.dir` 指向 vault 里的一个文件夹,**新增**的笔记就会自动转换导入到
`<content.dir>/inbox/<YYYY-MM-DD>-<哈希>/`(日期取 `YYYY-MM-DD` 形式的父目录
名,其次 frontmatter 的 `saved`,再次当天)。监听启动时已经存在的文件只标记
不导入——要补导就调 `POST /api/wiki/inbox/import {path}`。源文件内容变了会
重新导入到同一个地址。转换规则:

- `![[图片|说明]]` 嵌入:先在笔记的 `_assets/<笔记名>/` 找,再 `_assets/`,
  再笔记同目录;找到的文件**复制到导入后的笔记目录里**——删笔记目录就删干净
  它名下的一切。找不到的嵌入变成明晃晃的 `*[missing attachment: …]*` 标记。
- 能解析到站内笔记的 `[[双链]]` 保持为真链接;其余压平成斜体。
- `==高亮==` → `<mark>`;单行 `$$x$$` 展示数学规整成三行形式。
- Obsidian 剪藏的 frontmatter(`author` / `source` / `url` / `saved`)变成
  一行 `> Source: …`;描述从第一段实质内容自动提取。
- 导入时加上的字——`Inbox` 栏目名、`Obsidian sync · <日期>` 副标题、Source 那一行、
  链接文字、缺附件标记——用缺省语言写(中文写成「收件箱」「Obsidian 同步」「来源：」
  「原文链接」「缺少附件：」;中、英、德各有一套,别的语言用英文)。

`inbox.ignore` 用来跳过噪音:每一项按 vault 相对路径前缀和文件名前缀匹配,
命中任意一个就跳过——`['daily/']` 跳过整个文件夹,`['scratch-']` 按名字跳过文件。

### 对外分享

把单篇笔记发布成**密码门控的静态快照**,托管在你自己架的网关上——见
[分享与网关契约](#分享与网关契约)。

### 同步到别的 wiki

把一篇笔记发布到另一个 inkbrush wiki,在那边作为一份指回原文的只读副本
存在——走对方的 git 仓库和对方自己的 CI,两台服务器之间永不通话。见
[同步:发布到别的 wiki](#同步发布到别的-wiki)。

### 账号 chip

显示登录者(身份注册表开启时含角色)、列出可用的登录方式、让成员改自己的名字
(名字旁的铅笔),并给管理员打开成员对话框。站点 chrome 里有 `[data-inkbrush-slot="account"]` 槽位就入槽,
没有就固定浮在右上角(`--wiki-chip-top` / `--wiki-chip-right` 微调)。
块把手的视口定位会避让 `[data-inkbrush-sticky]` 标记的吸顶元素
(回退找 `.site-nav`),不会藏到你的吸顶导航条底下。

## 界面语言

CMS 界面内置英文、中文与德文,按站点自己的 `<html lang>` 逐页选择:主标签是
`zh` 用中文,是 `de` 用德文,其余用英文。刻意不设配置开关——站点本来就声明了
自己的语言。日期格式跟随同一选择,报错也一样:服务端把每种失败报成代码加参数,
由页面按自己的语言写成句子。

## 配置(`inkbrush.config.ts`)

一台部署机器一份,放站点根,已 git-ignore(模板
`inkbrush.config.example.ts`;类型 `astro-inkbrush/config`)。**没有配置文件
也完全可用**:默认只开本地登录,其余全关。

```ts
import { defineInkbrushConfig } from 'astro-inkbrush/config';

export default defineInkbrushConfig({
  auth: {
    dev: true,                    // 对外可达的部署绝不能开
    google: false,                // 或 { allowedDomains: ['acme.com'], baseUrl: 'https://…' }
    // googleSaml: { entryPoint, idpEntityId, certFile, allowedDomains?, baseUrl },
    // session: { format?, cookieName?, cookieDomain?, ttlDays?, trustedOrigins? },
  },
  // identity: { dir: '.wiki/identity', roles?, defaultRole?, adminRole?, autoRegister? },
  inbox: { dir: '~/vault/收件箱', ignore: ['daily/'] },   // 省略 dir = 不监听
  autocommit: false,
  autopush: false,
  // follow: autopush,
  // claude: { bin: 'claude', model: '…', companions?: (note) => [...], rules?: [...] },
  // content: { dir: 'src/content/notes', locales: [...] },
  // share: { gatewayUrl: 'http://gateway.internal:8787', publicBase: 'https://share.example.com', prewarm: true, followIdleMinutes: 20 },
  // syndication: { name: 'vortex-wiki', peers: [{ id: 'chaser', title: 'Chaser Wiki', repo: 'git@github.com:acme/wiki.git', url: 'https://wiki.acme.com/wiki/{id}/' }] },
});
```

| 配置项 | 默认 | 作用 |
|---|---|---|
| `auth.dev` | `true`(只服务本机) | 昵称+邮箱即时登录。默认只服务回环地址;显式 `true` 才对所有客户端开放——对外可达的部署绝不能开 |
| `auth.google` | 关 | Google OAuth——[配置步骤](#google-oauth) |
| `auth.googleSaml` | 关 | Google Workspace SAML SSO——[配置步骤](#google-workspace-saml-sso) |
| `auth.session` | hmac 默认值 | 会话 cookie 行为——[会话](#会话)一节 |
| `identity` | 关 | 文件式成员注册表——[身份注册表](#身份注册表与成员管理) |
| `inbox.dir` | 关 | Obsidian 收件箱监听目录(支持 `~/`) |
| `inbox.ignore` | `[]` | 导入跳过清单(路径/文件名前缀) |
| `autocommit` | `false` | 每次保存后在内容仓自动 git commit(作者 = 登录用户) |
| `autopush` | `false` | 每次 autocommit 后异步 git push,只在 origin 仍停在这次保存所基于的那个提交时推得上去;origin 动过、推送被顶回时,把检出里没推过的保存重放到 origin 之上再推一次——部署机开启 |
| `follow` | 同 `autopush` | 每分钟取一次内容仓的上游,把检出变成上游的尖端、再把检出自己没推过的保存重放在上面(与推送被顶回时同一种更新);开着 `autopush` 时把这些保存推上去。「自己的保存」是检出里任何一个上游曾经的尖端都不包含的提交;上游曾经的尖端取跟踪分支 reflog 每一行(一次取或一次推)前后两侧写着的提交,所以有人故意把分支退回或改写时,检出照着新的分支走,被撤掉的提交不会被带回去。服务器监视自己的工作区,别处推来的笔记连同页头的标题、描述不重启就生效;一次更新改了站点配置、开发服务器原地重启之后也一样:Astro 7.4 起(引擎对 Astro 的版本要求从这里开始)内容层的加载器会挪到重启后的文件监视器上,更早的版本里它们还挂在已关掉的旧监视器上,正文照常更新,每一页的标题和描述却停在旧版。检出另有前进办法的站点关掉它,比如每个上游版本先校验再切换的站 |
| `skipCi` | `false` | 每条自动提交的信息末尾加一行 `[skip ci]`——站上保存与线上就是同一台服务器(一站一面)时开启,保存本身已经生效,不该再让任何流水线重建或重启 |
| `claude.bin` / `claude.model` | `'claude'` / CLI 自身默认 | AI 端点用哪个 CLI / 哪个模型 |
| `claude.companions` | 无 | `(note) => string[]`——笔记目录之外,任务还可以读写的项目相对路径(文件或目录) |
| `claude.rules` | `[]` | 站点自己的写作规范,追加在方言规则之后进入每条提示词 |
| `content.dir` | `'src/content/notes'` | 笔记内容根目录(相对站点根) |
| `content.locales` | zh/en/de 表 | 笔记语言表——[见下](#contentlocales) |
| `share` | 关 | 快照分享——[分享](#分享与网关契约)一节 |
| `share.prewarm` | `false` | 后台保温快照构建——[分享](#分享与网关契约)一节 |
| `share.followIdleMinutes` | `20` | 笔记安静这么多分钟后分享自动重发;`0` = 只手动发布——[分享](#分享与网关契约)一节 |
| `server.trustProxy` | `false` | 推导本服务自身 origin 时是否采信 `x-forwarded-host`/`-proto`——有反代在前面就开,否则别开 |
| `syndication.name` | — | 本站在对方那边的名字(副本的 `origin.wiki`、暂存分支的 `syndicate/<name>/` 命名空间);配了 peers 就必填——[同步](#同步发布到别的-wiki) |
| `syndication.peers` | `[]` | 本站往哪些 wiki 发布:`{ id, title, repo, branch?, contentDir?, url, locales?, map? }`——[同步](#同步发布到别的-wiki) |

配置在启动时校验:cookie 名/域不合法、`trustedOrigins` 不是纯 origin、
登录或网关地址不是 http(s)、`content.dir` 是绝对路径、只开 `autopush` 不开
`autocommit`、同步的 peer 缺 `{id}` 页面地址、id 不合规或重复、没给本站
起名,都会拒绝启动并点名字段。

改动配置文件后,下一次请求即生效(服务端热更)——唯独收件箱监听目录是
dev server 启动时创建的,改它要重启。

所有可选功能遵循同一套三态:**关**(配置里省略——路由 404,按钮压根不
渲染)、**就绪**(可用)、**未配全**(配置里开了但缺 env/证书——按钮置灰,
路由返回 503)。接口留好,绝不半死不活。

### `content.locales`

笔记语言表决定语言识别、语言切换按钮和 AI 翻译的目标语言。笔记 id 用路径
前缀标语言;**必须恰好有一条 `prefix: ''`**——那是默认语言,它的笔记不带
前缀、直接放内容根。code 与 prefix 都不得重复,非空 prefix 只能是单个路径段
(`en/`),否则拒绝启动。语言切换按钮只出现在默认语言的页面上:读译文的人
只读这一种语言,所以其他语言的页面不链接到任何别的语言——没有切换按钮;同步
弹窗里指向笔记本身和对方副本的链接打开的是默认语言的页面,在这些页面上也一并
不显示。默认表:

```ts
locales: [
  { code: 'zh', prefix: '',    label: '中文',    promptName: '中文' },
  { code: 'en', prefix: 'en/', label: 'English', promptName: 'English', appendixTitle: 'Appendix' },
  { code: 'de', prefix: 'de/', label: 'Deutsch', promptName: 'Deutsch（德语）', appendixTitle: 'Anhang' },
]
```

`label` 是语言切换按钮上的显示名,`promptName` 是翻译提示词里对这种语言的
称呼,`appendixTitle` 是译文附录部分的标题(默认 `'Appendix'`)。前缀必须是
`''` 或以 `/` 结尾;重复、或默认语言不是恰好一条,启动时直接报错——这里出错
的代价是笔记被静默归错位置,所以宁可吵。

### 环境变量覆盖

环境变量对配置做**单次运行**的临时覆盖(配置文件才是常驻真源):

| 变量 | 覆盖 |
|---|---|
| `WIKI` | `1` 开启 wiki 模式(仅 dev;必需;无配置文件对应项) |
| `WIKI_DEV_LOGIN` | `auth.dev`(`0`/`1`) |
| `WIKI_ALLOWED_DOMAIN` | `auth.google.allowedDomains`(逗号分隔) |
| `WIKI_BASE_URL` | `auth.google.baseUrl` / `auth.googleSaml.baseUrl` |
| `WIKI_SAML_SSO_URL` | `auth.googleSaml.entryPoint` |
| `WIKI_SAML_IDP_ENTITY_ID` | `auth.googleSaml.idpEntityId` |
| `WIKI_SAML_CERT_FILE` | `auth.googleSaml.certFile` |
| `WIKI_SAML_ALLOWED_DOMAIN` | `auth.googleSaml.allowedDomains`(逗号分隔) |
| `WIKI_SESSION_FORMAT` | `auth.session.format`(`hmac`/`jwt`) |
| `WIKI_COOKIE_NAME` | `auth.session.cookieName` |
| `WIKI_COOKIE_DOMAIN` | `auth.session.cookieDomain` |
| `WIKI_SESSION_TTL_DAYS` | `auth.session.ttlDays` |
| `WIKI_TRUSTED_ORIGINS` | `auth.session.trustedOrigins`(逗号分隔) |
| `WIKI_IDENTITY_DIR` | `identity.dir`(设置即启用 identity 模块) |
| `WIKI_INBOX_DIR` | `inbox.dir`(设为空字符串 = 本次运行不监听) |
| `WIKI_INBOX_IGNORE` | `inbox.ignore`(逗号分隔) |
| `WIKI_AUTOCOMMIT` / `WIKI_AUTOPUSH` / `WIKI_FOLLOW` / `WIKI_SKIP_CI` | `autocommit` / `autopush` / `follow` / `skipCi`(`0`/`1`) |
| `WIKI_TRUST_PROXY` | `server.trustProxy`(`0`/`1`) |
| `WIKI_CLAUDE_BIN` / `WIKI_CLAUDE_MODEL` | `claude.bin` / `claude.model` |
| `WIKI_SHARE_GATEWAY_URL` / `WIKI_SHARE_PUBLIC_BASE` | `share.gatewayUrl` / `share.publicBase` |
| `WIKI_SHARE_PREWARM` | `share.prewarm`(`0`/`1`) |
| `WIKI_SHARE_FOLLOW_IDLE_MINUTES` | `share.followIdleMinutes` |

`content.dir`、`content.locales` 与 `syndication` 没有环境变量覆盖——它们是
配置文件级的决定(同步压根没有密钥:git 用服务器自己的环境跑)。功能的**启用**也永远由配置文件决定,环境变量只能覆盖已启用功能的字段。

**密钥只走环境变量,绝不进配置文件**:`GOOGLE_CLIENT_ID` /
`GOOGLE_CLIENT_SECRET`(OAuth)、`AUTH_SECRET`(jwt 会话——缺失启动即报错)、
`ADMIN_EMAILS`(身份注册表播种)、`SHARE_GATEWAY_TOKEN`(网关 admin token)。

## 登录方式与会话

### 本地快速登录(默认只服务本机)

昵称+邮箱,无口令,即刻拿到会话。默认(没有配置文件、或没写 `auth.dev`)
**只服务本机回环地址**——`--host` 起的 dev server 会拒掉别的机器的快速登录。
显式写 `auth.dev: true` 才对所有可达客户端开放:只适合可信内网,对外可达的
部署绝不能开。

### Google OAuth

1. [Google Cloud Console](https://console.cloud.google.com/apis/credentials)
   → 创建 OAuth 2.0 Client ID(Web application)。
2. Authorized redirect URI 填
   `<auth.google.baseUrl>/api/wiki/auth/google/callback`
   (本机测试就是 `http://localhost:4321/api/wiki/auth/google/callback`)。
3. 配置里开启 `auth.google`,启动时带上密钥:
   ```bash
   GOOGLE_CLIENT_ID=… GOOGLE_CLIENT_SECRET=… WIKI=1 astro dev
   ```

id token 经 Google tokeninfo 端点验签(校 audience 与邮箱已验证),再过
`allowedDomains` 白名单——**默认拒绝**:空名单谁都进不来;要明确放行所有
Google 账号就写 `['*']`。名单项可以是域名(`acme.com`)也可以是完整地址
(`bob@gmail.com`)。登录 state 带签名、绑定发起登录的浏览器、只能用一次,
10 分钟过期——重放或过期的回调在服务端就会失败。回调和 SAML ACS 一样,任何
失败都 303 到 `/?login_error=<code>`——`google_state`(不是这个浏览器发起的、
已过期或已用过)、`google_error`、`wrong_domain` 或 `not_member`——原因写进
服务端日志。

### Google Workspace SAML SSO

OAuth 之外的第二条 Workspace 通道,适合"一个 IdP 应用、多个站点共享会话"
(搭配 jwt 会话 + 共享 cookie 域):

1. Google Admin console → Apps → Web and mobile apps → 添加**自定义 SAML
   应用**。记下 **SSO URL**(`entryPoint`)与 **Entity ID**(`idpEntityId`),
   下载证书、`certFile` 指向它——三种形态都认:完整多行 PEM、纯 base64 正文、
   或整个 `base64 -w0 cert.pem` 的产物。路径支持 `~/` 与相对站点根。
2. 应用的 SP 侧填:ACS URL = `<baseUrl>/api/wiki/auth/saml/callback`、
   Entity ID = `<baseUrl>/api/wiki/auth/saml/metadata`(Name ID = 邮箱)。
   要核对就直接打开 `GET /api/wiki/auth/saml/metadata`——证书还没配好时
   SP 元数据 XML 也能输出。
3. 配置开启 `auth.googleSaml: { entryPoint, idpEntityId, certFile,
   allowedDomains?, baseUrl }`。

登录流:`GET /auth/saml/login?return=…` 跳到 Google → Google 把断言 POST 回
ACS(验签、邮箱域过白名单、身份注册表开启时自动登记新用户)→ 303 回
`return`。相对路径的 return 恒放行;站外 origin 必须列入
`session.trustedOrigins`。**ACS 永不 500**——一切失败都优雅降级为
`303 /?login_error=<code>`,code 为 `saml_config` / `saml_disabled` /
`saml_response` / `saml_invalid` / `wrong_domain` / `not_member` /
`saml_error` 之一。`allowedDomains` 和 OAuth 一样默认拒绝:空表谁也进不来,
`['*']` 才是明说的全放行。

### 会话

两种格式;省略配置即 hmac 默认值(`wiki_session`、host-only cookie、30 天):

- **`hmac`**——用每站生成的密钥(`.wiki/secret`,首次运行生成,权限 0600)
  签名的 cookie。单站部署用它。
- **`jwt`**——HS256,密钥走 `AUTH_SECRET` 环境变量(缺失启动即报错)。配上
  `cookieDomain: '.example.com'` 即得跨子域 SSO:同域名下的姊妹应用可以
  验证同一枚 cookie。默认有效期 7 天(`ttlDays` 可改)。

角色永不写进 token——注册表每个请求现查,改角色、移人立即生效。登录回跳
地址(`?return=`、OAuth `state`、SAML RelayState)有开放重定向防护:相对
路径恒放行,`//`、`/\` 与控制字符恒拦截,站外 origin 必须在
`trustedOrigins` 里。

## 身份注册表与成员管理

`identity: { dir }` 启用文件式注册表:`<dir>/users.json`,纯 JSON
`[{ email, name, role, handle?, aliases? }]`,可与同机的其他应用共享同一份。注册表里的
`name` 就是这个成员在各处的名字——账号 chip、评论、修订记录、在站上保存时的
提交作者——从下一个请求起生效。`aliases` 是这个成员的其他邮箱——另一个账号、
git 提交上的邮箱:用其中一个登录就是本人登录(会话里是本人的邮箱、名字与角色),
按 git 历史给笔记署名的站点(`astro-inkbrush/people` 的 `peopleIndex(...).identify`)
也把带着它的提交算作本人的。成员的**简称**是 `@` 提及写的那段,分配一次就记在
记录上不再变:邮箱 `@` 前面那段按提及语法规整(`jane.doe@team.com` → `jane.doe`;
已被先来的成员占用时,再加上域名的第一节)。角色词汇表、SSO
首登的默认角色、管理员角色名全部可配(`roles` / `defaultRole` /
`adminRole`)。注册表开启期间,**所有需登录的路由都要求当前在册**——用户被
从名单里删掉后,其会话的下一个请求就会被拒(403)。

- `users.json` 还不存在时,用 `ADMIN_EMAILS` 环境变量(逗号分隔)播种管理员;
  一个管理员都没有时服务端拒绝启动注册表。
- `autoRegister`(默认 `true`)允许白名单域名下的首次 SSO 登录以
  `defaultRole` 入册;设为 `false` 则注册表变成只有管理员能扩的白名单——
  陌生用户被送回 `?login_error=not_member`。
- 管理员在**成员**对话框里管理(账号弹层 → 成员管理):原地改名、增删其他邮箱、
  改角色、增删成员(移除要点两次;管理员不能在这里移除自己)。服务端校验词汇表、
  名字(一行、最多 60 个字、不含 `<` `>`)、同一个邮箱不能属于两个人,并强制至少
  保留一名管理员。
- 每个成员都能在账号弹层里改自己的名字(`PUT /identity/me`),校验规则同上。
- 写入是原子的(临时文件 + 改名);文件损坏时拒绝服务,绝不装作"注册表为空"。

## 分享与网关契约

配好 `share` 后,`[data-inkbrush-slot="share"]` 槽位出现 **Share** 按钮
(站点必须提供槽位——没有槽位就没有按钮),登录用户即可把当前笔记发布为
静态快照。先选**谁能看**:

| 可见性 | 谁能读 | 搜索引擎 |
|---|---|---|
| 凭密码 | 有链接还得有密码 | 不收录 |
| 有链接就能看 | 拿到链接的人——猜不出的 id 就是钥匙 | 不收录 |
| 完全公开 | 所有人;可以有一个可读地址 `<publicBase>/<地址>/`,默认取笔记 id | 收录、canonical、进站点地图 |

1. **创建**——凭密码时弹层预生成 10 位密码(可改;最少 6 位);完全公开时可填
   地址(小写字母、数字、中间的连字符,最多 64 个字符;留空就用 id 地址)。
   有效期 7 天 / 30 天 / 永久三选一(凭密码默认 7 天,另两种默认永久)。
   服务端用站点自己装的 astro、白名单环境变量、10 分钟上限跑一次
   **WIKI-free 的生产模式 `astro build`**(`NODE_ENV=production`,与 dev
   进程自己的环境无关)。构建缓存在 `.wiki/share-dist`,只要任一构建输入
   (`src/`、`public/`、`packages/`、`vendor/`、astro 配置、包清单与锁文件)
   都没变就直接复用;冷构建耗时等于整站构建,所以进度实时流式回传。每次构建
   写进自己的目录,完整写完才替换缓存里的那一份,所以别处正在构建时(本进程或
   共用同一个 `.wiki/` 的另一个进程),分享拿到的也总是一份完整的构建。开
   `share.prewarm: true` 则后台保温:每 15 秒探测一次输入,站点改动后安静
   30 秒即重建,点分享时构建已就绪,只剩打包上传的几秒。随后抽出该路由的
   `index.html` 与完整资源闭包(HTML 属性 → CSS `url()`/`@import` → JS
   import 图),引用改写成 `./` 相对、除完全公开外注入 `noindex`,打成
   tar.gz PUT 给网关。分享 id 是 10 位 base58——不含 `0/O/I/l`,念出来不会错。
2. **密码**——只有凭密码的分享才有密码:从作者浏览器发到编辑机一次,在编辑机
   上 scrypt 哈希,发给网关的只有哈希;明文在哪里都不落盘,仅创建成功时显示
   一次。一篇笔记同时只有一个活跃分享:已有活跃分享时再创建会被拒(409)并
   回给现有链接。
3. **改谁能看**——活跃分享可以换成另一种可见性、换密码或换地址:弹层里的
   **改谁能看**一栏送 `POST /share/<id>/visibility`。`/s/<id>/` 是永久句柄,
   始终有效;可读地址换了,旧地址即刻失效,`/s/<id>/` 跳到新地址。换成凭密码
   会生成新密码并显示一次,旧的解锁 cookie 随之失效。只有**变成完全公开**才动
   内容:先按可收录的设置重发快照(此时网关仍按原可见性把守),最后才改网关
   属性——改失败,留下的只是一个没人收录的页面;钉住的分享不能直接改成公开
   (那会把笔记现状发出去),先解钉。其余改动(离开公开、密码与链接之间互换、
   换地址)只改网关属性,不发内容。网关答复不明时,本地记录以网关为准。
4. **跟随**——分享跟着笔记走。笔记改动后安静满 `share.followIdleMinutes`
   (默认 20 分钟——一段编辑结束了;存一个块不算一个版本),快照重建,字节与
   已发布版本不同就以无密码头的 PUT 推到同一个 id:链接、密码、有效期都
   不变,收件人看到的是新版。弹层里的**发布这一版**立刻做同一件事;
   **钉住当前版本**把分享冻在此刻(解除后继续跟随)。弹层写明链接现在是哪
   一版、笔记之后有没有改;分享 chip 上的小点同步这个状态(最新 · 有未发布
   改动 · 已钉住)。`followIdleMinutes: 0` 关掉自动发布,只手动发。
5. **撤销**——删掉网关上的目录,链接立刻 404。本地记录(含 `revokedAt`)
   保留在 `.wiki/data/shares.json` 作审计。

收件人打开链接就读:凭密码的先输密码;完全公开的在 `<publicBase>/<地址>/`
(`/s/<id>/` 会跳过去,id 是永久句柄)。

### 网关 admin API(自己实现一个)

网关是一纸契约,不是捆绑服务——任何实现了这套小小的 Bearer 鉴权 admin API
的静态托管都行(nginx + 目录树前面一个小应用,一下午的活):

| 调用 | 含义 |
|---|---|
| `GET /admin/s` | 健康/鉴权预检;引擎在昂贵的构建之前先打它(5 秒超时)。401 = token 不对 |
| `PUT /admin/s/<id>` | 带 `x-share-visibility`(或只带 `x-share-password`):创建/替换快照 `<id>`。请求体 = tar.gz,`index.html` 在包根——解压到你以 `/s/<id>/` 提供服务的目录即可。两个头都不带:原地更新已有分享的内容——目录原子替换,可见性、密码、地址与创建时间不变(有效期、笔记 id 没送头也不变);id 不存在答 404 |
| `PATCH /admin/s/<id>` | JSON `{ visibility?, passwordHash?, alias?, expiresAt? }`——只改分享是什么,不碰内容;`null` 清空地址 / 有效期。换到凭密码必须带 `passwordHash`,离开凭密码丢掉哈希,离开完全公开丢掉地址;地址被占答 409 |
| `DELETE /admin/s/<id>` | 删除快照 `<id>`(这里的 404 视为本来就没有);连带释放地址 |

PUT 的请求头:

| 头 | 内容 |
|---|---|
| `authorization` | `Bearer <SHARE_GATEWAY_TOKEN>` |
| `x-share-visibility` | `password` / `link` / `public`;创建时送。不送而只送 `x-share-password` = `password` |
| `x-share-password` | `scrypt$N$r$p$<salt-b64url>$<hash-b64url>`——N=2¹⁵、r=8、p=1、32 字节哈希。校验访客密码时按内嵌参数重算比对。凭密码时必带,另两种不得带;内容更新时不带 |
| `x-share-alias` | 完全公开分享的可读地址(1–64 个小写字母、数字与中间的连字符);网关在 `/<alias>/` 提供服务,`/s/<id>/` 跳转过去 |
| `x-share-expires` | 可选的 ISO-8601 时间戳;过期后应答 404/410 |
| `x-share-note` | 来源笔记 id(含非 ASCII 时 URI 编码)——仅供参考 |

网关的公开侧按可见性放行:凭密码的 `GET /s/<id>/…` 挡在密码框后面,与存储的
哈希比对;有链接就能看的直接发文件、加 `X-Robots-Tag: noindex`;完全公开的不加
robots 头、带 canonical、进 `/sitemap.xml`(`/robots.txt` 指向它)。网关永远
见不到明文密码,也不需要账号体系。

## 同步:发布到别的 wiki

在一个 inkbrush wiki 里写的笔记可以**发布到另一个 wiki**(对方,peer),在
那边作为一份**副本**存在,由对方当作自己的页面来渲染。笔记始终归原站(origin)
所有:副本在对方那边只读、记着自己从哪来;在原站的笔记页上,你能看到副本
在不在、是不是最新、对方有没有动过它、对方还在检查还是已经退回——并且一键
把当前版本发过去,或者把副本撤回。IndieWeb 管这叫 syndication:原文是正本,
副本指回原文。

### 发过去的是什么:单元

一篇笔记连同属于它的全部东西一起发布——这就是**单元**(unit):顶层笔记的
目录(hub 子页、演示模块、附件)加上每个语言前缀下的同名目录(`chasing/`、
`en/chasing/`、`de/chasing/`)。每个普通文件连同字节和 git 模式一起走:可执行
的脚本到了那边还是可执行的。单元以顶层 id 命名,`<unit>/index.{md,mdx}`
存在即存在。副本落在与原文完全相同的 id 上——不改名,所以副本之间的链接、
附件地址、`demo="<id>/…"` 一类的属性原样有效。对方在同一 id 上已有自己的
笔记时,发布只有在你明确说要**接管**(adopt,即替换它)时才会进行。

### 两个 frontmatter 字段(请在你的 schema 里声明)

```yaml
# 原文上——可选
syndication: false            # 这篇永不发布到任何地方
# 或
syndication:
  chaser:                     # syndication.peers 里的 peer id
    domains: [infra, llm]     # 在那边的副本里,这些字段取这些值
    kind: essay               # (null = 从副本里去掉该字段)

# 副本上——原站提交副本前盖的戳,永远是最后一个键
origin:
  wiki: vortex-wiki           # 原站的 syndication.name
  revision: 3f9c2a1b7d4e5f60  # 副本内容的摘要
  synced: 2026-09-23T10:21:07Z
```

单元里任何一篇写了 `syndication: false`,整个单元就不发;这个字段永远不会
进副本。带 `origin` 的笔记就是副本:引擎拒绝对它所在单元的一切本地改动
(块保存、回滚、AI 改写、翻译——一律 423,`code: 'copy'`),原站也绝不把
副本再往外发。两个字段都是引擎定义的;加进内容仓的 schema(`_meta/schema.ts`,
zod 工厂写法):

```ts
syndication: z.union([z.literal(false), z.record(z.string(), z.record(z.string(), z.unknown()))]).optional(),
origin: z.object({ wiki: z.string().min(1), revision: z.string().regex(/^[0-9a-f]{16}$/), synced: z.coerce.date() }).optional(),
```

### 副本长什么样:变换

副本与原文恰好只在三处不同,全部由原站根据它对两边的了解决定:

- **frontmatter。**对方的 `map` 把分类值改成对方的口径
  (`map: { domains: { ai: 'llm', internal: null } }` 会把 `[ai, internal, x]`
  变成 `[llm, x]`;列表去重);然后笔记自己的 `syndication.<peer>` 整字段覆盖;
  最后去掉 `syndication`。每一处改动都只动那一个键所在的行——frontmatter 的
  其他每个字节原样保留。
- **双链。**对方会解析到同一篇的链接原样保留;对方会解析到别处的(对方也有
  同名标题、对方没有那个语言镜像)改写成显式 id;指向对方将不会有的笔记的
  (在本单元之外、又不是本站在那边的副本)变成它的可见文字(已转义),并
  列进发布计划。
- **根相对链接。**指向这类笔记的 Markdown 链接变成链接文字;图片和 JSX 的
  `href`/`src` 不动,列为警告。

其他一切——正文、模块、附件——逐字节原样,每个文件保持原来的模式。变换是
确定的,所以**修订号**(revision:对单元文件算的摘要取十六个十六进制字符——
笔记按「frontmatter 排序后的 JSON(不含 `origin`)+ 正文」算,其他文件按
git blob id 算;可执行文件的那一项前面加它的模式 `100755:`,普通文件的
那一项不加)不论谁来算都一样:改 frontmatter 的排版、盖 `origin` 的戳不改变
它,改正文或附件、翻转可执行位一定改变它。

### 传输:对方的 git 仓库

两个 wiki 的服务器永不通话。副本只经对方的内容仓库到达对方,而且只经对方
自己的 CI 才能进入对方的已发布分支:

```
原站                                        对方的仓库(GitHub)                       对方的 CI
────                                        ──────────────────                       ─────────
.wiki/data/syndication/<peer>.git ◀─fetch─  refs/heads/main            (已发布的最新提交)
  (bare、部分克隆:超过 1 MiB 的            refs/heads/syndicate/<name>/<unit>  ◀─── syndication-gate prepare
   blob 留在远端)                            refs/heads/syndication-verdicts     ◀─── syndication-gate finish
发布 ──在最新提交上做一个提交──push──▶       refs/heads/syndicate/<name>/<unit>  ───▶ 在合入后的提交上跑对方自己的检查
                                                                                     ├─ 通过:推进 main,删掉暂存分支,去掉 <name>/<unit>.json
                                                                                     └─ 不过:<name>/<unit>.json 写到 syndication-verdicts 分支,删掉暂存分支
```

1. **发布**(`POST /syndication/<peer>/publish`):拉取镜像;从对方的最新
   提交判断那边应该是什么(空着;本站的副本、且在记录的修订号上;对方自己
   的笔记——只有 `adopt` 才行;对方改过的副本——只有 `force` 才行);变换
   单元;用**本站**的正文关卡检查每一篇(整页管线、内容守门、MDX 编译——
   绝不用对方的 schema,那是对方的事);盖 `origin` 戳;在对方最新提交上做
   一个提交,树 = 最新提交的树、把单元的目录整个换掉(在 bare 镜像里用一个
   临时 index 做,任何地方都不检出);`--force` 推到
   `syndicate/<name>/<unit>`;然后等把关结果——最多八分钟、每十秒看一次——
   最后回复副本的状态。提交的作者是登录用户(`姓名 <邮箱>`——对方历史里
   记的署名,有意为之),提交者是服务器的 git 身份,提交信息用 trailer 说明
   这次提交的意图,把关脚本逐条核对:

   ```
   wiki: chasing synced from vortex-wiki (3f9c2a1b7d4e5f60)

   Syndication-Origin: vortex-wiki
   Syndication-Unit: chasing
   Syndication-Action: publish            | withdraw
   Syndication-Expect: none | adopt | <原站看到的修订号>
   Syndication-Revision: 3f9c2a1b7d4e5f60  (只有 publish 有)
   Syndication-Force: yes                  (只有强制时有)
   ```

2. **撤回**(`POST /syndication/<peer>/withdraw`):最新提交去掉单元目录,
   同样推上去;立即回复,带上待检查的提交(客户端轮询)。

3. **把关**在对方的 CI 里跑,每次有推送到 `syndicate/**` 就跑(工作流见
   下),整轮只认这次推送送到的那一个提交(`--staged`)。`prepare` 完全从
   git 重新推导:分支名里的来源在本仓接受的名单里(`--origins`);分支名与
   trailer 一致;单元是对方的一个笔记单元(单段 id;不是 `_meta`、`docs`、
   `inbox`、`node_modules`、语言段或点开头的名字——对方的扫描与检查会跳过
   的名字——也不是 `main` 上已经是文件的路径);提交只改了单元的目录,且
   只有普通文件(普通或可执行;没有符号链接、子模块、点开头的路径,没有
   同时含 index.md 与 index.mdx 的笔记目录);每篇笔记都带着本次修订号的
   `origin`,文件——字节和模式——摘要等于修订号;单元在 `main` **当前**最新
   提交上的状态仍然允许这次提交
   (与原站同一套规则,所以和对方并发改动撞上时会以 `moved` 或 `changed`
   退回,绝不盲合);然后拼出**合入后的提交**——当前最新提交、单元目录换成
   暂存的那份、作者与提交信息不变——核对它与最新提交只在这些目录下有差别,
   再 detached 检出,让对方平时那套检查跑在将要合入的那个提交上。这次提交
   里把关脚本读不了的东西同样算退回,绝不留下悬着的分支。`finish --ok` 把检查过的那个提交原样推进
   `main`;期间 main 前进了就以退出码 3 拒绝,工作流重新 `prepare`、重新检查
   (最多三轮)——没检查过的东西永远推不上去。然后只有暂存分支仍指向被检查
   的那个提交时才删它(更新的提交留着),并去掉这个单元的退回记录文件。
   `finish --fail` 把检查输出收窄到这个单元,作为关于那个提交的
   `<name>/<unit>.json` 写到对方的 **`syndication-verdicts`** 分支——在该分支
   最新提交上做一个提交(期间分支前进了就在新提交上重做这一个文件的改动),
   这条分支由对方的规则集把发送方挡在外面——同样带租约地删掉暂存分支。

4. **状态**全部从镜像的 ref 推出——原站不存任何 git 本身没说的东西:
   `absent`(id 空着)、`occupied`(对方自己的笔记;发布即接管)、`foreign`
   (别的 wiki 的副本;绝不动)、`current`(副本的摘要 = 记录的修订号 = 现在
   发过去会是的样子)、`behind`(副本完好,但本站这边改了)、`changed`(收到
   后在对方那边被改过——摘要与记录的修订号不同;发布要 `force`)。此外还有
   **提交状态**,以暂存提交的 sha 为身份:暂存分支还在就是 `pending`(不管
   它的提交写了什么),退回记录仍然是答案时就是 `rejected`——被退回的发布,
   在现在发过去会是的修订号仍等于被退回的那个时算数(笔记或覆盖一改就作废);
   被退回的撤回,在副本还在时算数——附对方检查的原话。

### 对方那边:`scripts/syndication-gate.mjs`

由对方的 CI 在其内容仓库**自己的已发布分支**的检出里运行——绝不检出推上来
的分支:提交上来的那个提交只当 git 对象读(检出里没有就按 sha 从远端取),
进工作区的只有把关脚本拼出来的合入后提交。两个子命令都有 `--help`:

```
node <engine>/scripts/syndication-gate.mjs prepare --branch "$GITHUB_REF_NAME" --staged "$GITHUB_SHA" --origins <a,b> \
    [--base main] [--remote origin] [--content-dir ''] [--locales en/,de/]
    → 标准输出:合入后提交的 sha;工作区已检出到它;退出码 0
    → 退出码 2:这次提交不合约定——退回记录已写好并推送
      (来源不在 --origins 里的,退出码 2 且什么都不记录)
    → 其他非零:把关脚本本身出错
node <engine>/scripts/syndication-gate.mjs finish --branch … --staged … --promoted <sha> --origins <a,b> --ok
    → 退出码 3:prepare 之后 main 前进了——重新 prepare、重新检查
node <engine>/scripts/syndication-gate.mjs finish --branch … --staged … --promoted <sha> --origins <a,b> --fail --problems <file>
```

`--staged` 是这次推送送到的提交(`$GITHUB_SHA`):整轮只裁定这一个提交,
之后分支指到哪里都不管。`--origins` 列出本仓接受哪些 wiki 的副本;没有默认
值,不给就不跑。它本身不做任何身份认证:部署密钥没法限定到某一个来源的
分支,所以本仓接受的每一把凭据都能推任何一个被接受来源的暂存分支——接受
两个来源,就等于这两个 wiki 在本仓的副本上互相信任。`--content-dir` 是仓库里的笔记根目录(默认仓库根),
`--locales` 是对方除默认语言外服务的语言前缀(默认引擎的表 `en/,de/`)——
动到对方不服务的语言目录的提交会被退回。参考工作流:

```yaml
name: Syndication gate
on:
  push:
    branches: ['syndicate/**']
concurrency:
  group: syndication-gate-${{ github.ref }}
  cancel-in-progress: false
jobs:
  gate:
    if: ${{ !github.event.deleted }}
    runs-on: ubuntu-latest
    steps:
      # 检出的是本仓自己的 main——推上来的提交是发送方的,永远不进工作区;
      # 把关脚本只把它当 git 对象读,检出的只有它拼出来的合入后提交
      - uses: actions/checkout@v4
        with: { ref: main, fetch-depth: 0, persist-credentials: false }
      - uses: actions/setup-node@v4
        with: { node-version: '24' }
      - name: gate
        env:
          GATE: engine/scripts/syndication-gate.mjs   # 引擎在你这里检出的位置
          ORIGINS: vortex-wiki                         # 本仓接受哪些 wiki 的副本
          BOT_SSH_KEY_B64: ${{ secrets.BOT_SSH_KEY_B64 }}
        run: |
          set -euo pipefail
          git remote set-url origin "git@github.com:${GITHUB_REPOSITORY}.git"
          # 合入用的钥匙只在把关脚本自己运行时存在:prepare 与 finish 之前写出,
          # 检查之前删掉,检查在没有这个密钥变量的环境里跑
          key="$RUNNER_TEMP/bot-key"
          hide_key() { rm -f "$key"; }
          restore_key() { (umask 077; printf '%s' "$BOT_SSH_KEY_B64" | base64 -d > "$key"); }
          gate() { GIT_SSH_COMMAND="ssh -i $key -o IdentitiesOnly=yes" node "$GATE" "$@"; }
          for round in 1 2 3; do
            restore_key
            set +e
            promoted=$(gate prepare --branch "$GITHUB_REF_NAME" --staged "$GITHUB_SHA" --origins "$ORIGINS")
            code=$?
            set -e
            if [ "$code" = 2 ]; then echo "退回——退回记录已写好"; exit 0; fi
            test "$code" = 0
            hide_key
            # 检查的报告是它们的标准输出(即问题文件);标准错误留在这份日志里
            set +e
            env -u BOT_SSH_KEY_B64 ./your-content-checks.sh > "$RUNNER_TEMP/checks.log"
            checks=$?
            set -e
            cat "$RUNNER_TEMP/checks.log"
            restore_key
            if [ "$checks" != 0 ]; then
              gate finish --branch "$GITHUB_REF_NAME" --staged "$GITHUB_SHA" --promoted "$promoted" --origins "$ORIGINS" --fail --problems "$RUNNER_TEMP/checks.log"
              exit 1
            fi
            set +e
            gate finish --branch "$GITHUB_REF_NAME" --staged "$GITHUB_SHA" --promoted "$promoted" --origins "$ORIGINS" --ok
            code=$?
            set -e
            if [ "$code" = 3 ]; then continue; fi   # main 前进了:重新 prepare、重新检查
            exit "$code"
          done
          # 三轮用完:退回这次提交,暂存分支不会悬着(原站可以重新提交)
          echo "main 连续三轮都在前进——请重新提交" > "$RUNNER_TEMP/checks.log"
          restore_key
          gate finish --branch "$GITHUB_REF_NAME" --staged "$GITHUB_SHA" --promoted "$promoted" --origins "$ORIGINS" --fail --problems "$RUNNER_TEMP/checks.log"
          exit 1
```

对方为此不需要任何 inkbrush 配置:它的仓库、它的 CI、它的 schema(必须
声明 `origin`)就是对方那边的全部。检查跑在合入后的提交上,里面有发送方的
文件:检查绝不能执行提交上来的内容(只编译、只校验,不 import 提交上来的
模块、不运行提交上来的脚本),否则就放到一个不持有任何密钥的独立作业里跑。
合入用的凭据只在把关脚本自己运行时存在——检查的文件和环境里都没有,如上。对方的检查必须覆盖每一篇提交上来的
笔记——把关脚本接受的单元名都是对方扫描与检查看得见的名字;它们跳过的名字
(`_meta`、`docs`、`inbox`、`node_modules`、语言段、点开头的名字)一律保留,
免得东西落在没人检查的地方。`check-content` 的报告写到标准输出,工作流抓的
就是它作问题文件;插件自己在标准错误上的杂音留在 CI 日志里。

检查跑的是整个内容目录,退回记录说的是一个单元:`finish --fail` 先把报告收窄再写进去。
报告里一个页面的块——一行 `✗ <路径>`(这一页不过)或 `⚠ <路径>`(警告,列出来但
不算不过),路径相对内容目录,下面缩进的几行是它的条目,`check-content` 与
`check-language` 都按这个格式打印——只要是不过的块,不论是哪一页都留着:任何一处
不过都是这次没有合入的原因;不属于任何页面块的行(别的检查的输出、汇总行)也都
留着。警告块只留单元自己的页面(它在各个语言目录下的那几份)。不过的内容排在前面,
单元自己的不过排在最前;单元的警告排在后面,警告条数那一行和代码语言那段说明按
留下来的警告重写。最多记 200 行。

### 硬性要求:接收仓库上的规则集

push 触发的工作流跑的是推上来那个提交里的工作流定义,而对方的检查会
import 对方自己的 schema 和模块。所以发送方的凭据——原站用来推送的部署
密钥或 app——必须碰不到暂存分支以外的任何东西,否则接受同步就等于接受
以对方合入身份执行代码。**没有这两条规则集就不要接受同步**(仓库设置 →
Rules → Rulesets):

- **推送规则集**(target:所有推送),开 **Restrict file paths**:
  `.github/**/*` 与 `_meta/**/*`(对方的检查还会执行什么就再加什么——
  `package.json`、脚本)。豁免名单:对方自己的人和合入身份所在的团队;
  发送方绝不豁免。
- **分支规则集**,作用于 **`syndicate/**` 之外的所有分支**(包含 *All
  branches*,排除 `refs/heads/syndicate/**/*`),开 **Restrict creations**、
  **Restrict updates**、**Restrict deletions**,豁免名单同上。这样发送方只能
  建、改、删 `syndicate/**`,`main` 只经把关前进。
- **标签规则集**(所有标签),同样三项限制、同样的豁免名单。

每个模式都要以 `/**/*` 结尾:GitHub 按路径语义匹配这些模式,结尾单独一个
`**` 只匹配一层——`refs/heads/syndicate/**` 匹配不到 `syndicate/<来源>/<单元>`,
`.github/**` 匹配不到 `.github/workflows/gate.yml`。

**豁免只能按团队(或具体的人)给,绝不能按仓库角色或组织管理员给。**GitHub
把有写权限的部署密钥当作持有仓库角色来判定:给 *Maintain*、*Admin* 或
*Organization admin* 开豁免,发送方的部署密钥就会穿过上面每一条规则,推送
只提示 "Bypassed rule violations" 而不被拒绝。接受任何提交之前,先用发送方
自己的凭据自检:推 `main`、建 `syndicate/**` 以外的分支、推标签、推一个改到
`.github/**` 的 `syndicate/**` 提交,都必须被 `GH013: Repository rule
violations` 拒绝。

有了这两条,发送方的凭据至多能暂存一次提交,而暂存的东西在执行或合入
之前都要经把关裁定;`syndication-verdicts` 分支在 `syndicate/**` 之外,退回
记录只有把关脚本能写。规则集分得清发送方和本仓自己的人,分不清发送方彼此:
接受多个来源时,每个来源都能以任何被接受的名字暂存(见上文 `--origins`)。

### 安全模型

- **不共享凭据。**原站用自己的 git 环境推送(与 autopush 同一套 ssh 配置或
  凭据助手)——它只需要对方 `syndicate/**` 分支的写权限,上面的规则集也只
  给它这么多。对方的 CI 用对方自己的身份推进。任何一方的 token 都不会到
  另一方的服务器上,引擎也不读任何 token:`syndication` 没有环境变量。
- **不跑对方的代码。**原站从镜像里读对方的笔记(frontmatter 按 YAML 解析),
  绝不 import 对方的 schema 或模块;对方在合入前用引擎的把关脚本和自己的
  检查跑在合入后的提交上。
- **署名。**暂存提交与合入后的提交以登录用户为作者(姓名与邮箱),提交信息里
  写着发送方的 `syndication.name`,副本的每一篇笔记都带 `origin`。
  `syndication` 字段(逐站覆盖)永不离开原站。
- **不盲合。**把关脚本用与原站相同的规则在当前最新提交上重新裁定,所以在
  原站查看与把关运行之间对方改过或换过修订号的副本会被退回而不是被覆盖,
  原站也能看到原因;推进 `main` 的正是检查跑过的那个提交,运行中途被替换
  的提交既不会被拿这次的结果裁定,也不会被删掉。

## @提及

`@简称` 指名册上的一个成员:`@jane.doe` 在笔记与编辑器预览里渲染成指向这个成员
页面的链接,显示这个成员现在的名字(`<a class="mention" data-mention="jane.doe">Jane
Doe</a>`)。`@` 前面不能紧挨 ASCII 字母、数字或 `_ . / \ @ -` 之一(所以
`jane@team.com`、`pkg/@scope`、路径都不算);前面是别的字符都行,包括中文。简称到
最后一个字母或数字为止,句末标点不算进去;简称后面紧跟 `@` 的是邮箱的一部分。
`\@` 原样保留,代码与链接里不解析,不是任何成员简称的 `@词` 也原样保留。源码里
只存简称、不存名字,所以成员改了名,所有笔记跟着变;译文里 `@简称` 原样照抄
(翻译契约里写明了这一条)。

语法与 remark 变换在 `astro-inkbrush/mentions`(`remarkMentions({ resolve })`,
建索引用的 `mentionedHandles(source)`;浏览器端可用)。解析归站点:
`resolve(handle)` 返回 `{ name, url }` 或 undefined,由 `astro-inkstone` 的
`sitePluginSets({ mentions: { resolve } })` 挂上。编辑器的 `@` 补全读
`GET /identity/people`:每个成员一行,首字母、名字、简称,简称或名字里某个词以输入
开头的排在前面;选中写入 `@简称`。

## 双链

`[[目标]]`、`[[目标|显示文字]]`、`[[目标#锚点]]`——笔记与编辑器预览里可用,
编辑器里有 `[[` 自动补全(限定在本篇的语种;输入语种前缀可打开另一语种。
评论渲染数学但不解析双链)。`![[嵌入]]`、引用
惯用法 `[[1]](#ref)` 与转义写法 `\[[x]]` 刻意不算双链。解析顺序:

1. **来源笔记的语言镜像优先**——`en/` 笔记里的 `[[X]]`,若 `en/X` 存在则
   解析到它;
2. **精确 id**(包括显式写前缀的 `[[en/X]]`);
3. **别名 / 品牌名 / 标题**,不分大小写——多篇命中 = *有歧义*。

id 匹配区分大小写,别名/标题回退不区分。解析不到永远不弄红构建:渲染成
`span.wikilink-dead`(tooltip 说明是查无此篇还是有歧义),同时触发站点的
`onBroken` 钩子供 lint 用。

## API 参考(`/api/wiki/*`)

鉴权列:公开 · 需登录 · 管理员(管理员 = 身份注册表开启且调用者的注册角色
等于 `adminRole`;模块关闭时这些路由 404)。

| 方法与路径 | 鉴权 | 行为 |
|---|---|---|
| `GET /me` | 公开 | 会话 + 各登录方式可用性 + 分享状态(注册表开启时含 `role`) |
| `POST /auth/dev` | 公开 | `{name,email}` → 会话 cookie;本地登录关闭时 403 |
| `GET /auth/google` | 公开 | 302 到 Google 授权页(`?return=` 经 `state` 携带) |
| `GET /auth/google/callback` | 公开 | code → 验签 → cookie → 302 回跳;失败一律 303 到 `/?login_error=<code>` |
| `GET /auth/saml/login` | 公开 | 302 到 IdP(`?return=` 作 RelayState) |
| `POST /auth/saml/callback` | 公开 | ACS;永不 500——失败一律 303 到 `/?login_error=<code>` |
| `GET /auth/saml/metadata` | 公开 | SP 元数据 XML(证书未配也能输出) |
| `POST /logout` | 公开 | 清除会话 cookie |
| `GET /meta/<id>` | 公开 | 笔记元数据:文件、标题、`locales`(各语言存在与否) |
| `GET /notes` | 公开 | 轻量笔记清单(自动补全与链接解析用) |
| `GET /block/<id>?start&end` | 需登录 | 读块源码 `{source, hash, start, end}`(400/416) |
| `PUT /block/<id>` | 需登录 | 写块 `{start,end,hash,source}`(409 锁冲突 / 422 构建错误);开 autocommit 时提交失败会回 `{ok:true, git:'failed'}` |
| `POST /render` | 需登录 | `{markdown, sanitize?, note?}` → HTML(默认消毒;受信路径解析双链) |
| `GET /revisions/<id>` | 需登录 | 该笔记的修订记录(最近 100 条) |
| `POST /revert/<id>` | 需登录 | `{id}` → 回滚该条块级修订(404/400/409/422;整文件记录 400) |
| `POST /claude/block` | 需登录 | NDJSON 流;300 秒上限;关页面照跑 |
| `POST /claude/ask` | 需登录 | NDJSON 流;300 秒上限;断连即杀;可续对话——但只有开启该会话的同一用户、同一笔记能续(否则 403;会话表在内存里,服务重启即清) |
| `POST /claude/translate` | 需登录 | NDJSON 流;30 分钟上限;目标语言已存在时 409 |
| `GET /inbox/status` | 需登录 | `{enabled, watching, seen, imported}` |
| `POST /inbox/import` | 需登录 | `{path}` 补导;路径锁定在 `inbox.dir` 内 |
| `GET /comments/<id>` | 公开 | 现存评论(删除已生效);作者只露 `{name, provider}`——邮箱永不出服务端;`canDelete` 按请求者计算 |
| `POST /comments/<id>` | 需登录 | 发评论(超一万字 413) |
| `DELETE /comments/<id>?cid=` | 需登录 | 只能删自己的(否则 403) |
| `GET /identity/users` | 管理员 | 成员表 + 角色词汇表 |
| `PUT /identity/users` | 管理员 | 全表覆盖写(校验名字、角色、一个邮箱只属一人;保护最后一名管理员) |
| `GET /identity/people` | 需登录 | 每个成员的 `{handle, name}`——`@` 补全用 |
| `PUT /identity/me` | 需登录 | `{name}`:调用者改自己的名字 |
| `POST /share` | 需登录 | 创建分享——`{note, visibility?, password?, alias?, expiresDays?}`(不写 visibility = 凭密码);NDJSON 流:`progress…` → `result`;该笔记已有活跃分享时 409 |
| `POST /share/<id>/visibility` | 需登录 | 改谁能看——`{visibility, password?, alias?}`,规则同创建;NDJSON 流:`progress…` → `result`;创建者或管理员(否则 403);发布进行中 409 |
| `GET /share?note=<id>` | 需登录 | 该笔记的活跃分享(note 参数必填);每条记录带按请求者算的 `canRevoke`、相对已发布版本的 `stale`/`noteChangedAt`,响应带本站的 `followIdleMinutes` |
| `POST /share/<id>/publish` | 需登录 | 按笔记现状重发分享——NDJSON 流:`progress…` → `result`;创建者或管理员(否则 403);发布进行中 409 |
| `POST /share/<id>/pin` | 需登录 | `{pinned}`——钉住的分享不再跟随笔记;创建者或管理员 |
| `DELETE /share/<id>` | 需登录 | 撤销——只有创建者本人,或注册表开启时的管理员(否则 403) |
| `GET /syndication?note=<id>` | 需登录 | `{unit, isCopy, peers[]}`——笔记所属单元、笔记本身是本站副本时的 `origin`(此时 `peers` 为空),以及在每个 peer 上的状态:`copy` 状态、`behind`、`revision`/`synced`/`copyUrl`、发布计划 `plan`(会发什么:数量、分类预览、降级的链接、警告)或 `refusals`,以及待检查/被退回的 `submission`;仓库拉不到的 peer 回 `state: 'unreachable'` |
| `GET /syndication/overview` | 需登录 | 按 peer 列出对方持有或正在裁定的本站每个单元,单元在本站已不存在时 `missing` |
| `POST /syndication/<peer>/publish` | 需登录 | `{note, adopt?, force?}` → NDJSON:`progress`(`stage`:fetching · preparing · checking · submitting · waiting,等待时带 `seconds`)→ 推送到暂存分支成功即 `submitted` `{commit, revision}` → `result` `{status}` 或 `error` `{code, problems?}`;状态里的 `submission` 带它的暂存提交 `commit`;code 有冲突类(`foreign`/`native`/`gone`/`moved`/`changed`/`digest-mismatch`)、`invalid`(本站关卡)、`refused`、`busy`、`pending`、`rejected`(对方检查结果在 `problems`)、`unreachable` |
| `POST /syndication/<peer>/withdraw` | 需登录 | `{note, force?}` → 立即 `{ok, status}`,撤回在对方那边待检查;错误 `{error, code, problems?}`(冲突 409,拉不到 502) |
| `POST /syndication/<peer>/overrides` | 需登录 | `{note, fields \| null}` → 设置或清除单元根笔记上的 `syndication.<peer>`(校验、入账、自动提交)→ `{ok, status}` |

AI 任务每用户最多同时 2 个、全机最多 4 个(超出 429);排队中的任务不占
名额。每类任务还有形状约束:块编辑不得改动笔记里选中块之外的任何内容
(伴随文件不受限),翻译除目标文件外什么都不能动——违反约束的结果整体作废。

通用规则:JSON 请求体必须以 `application/json` 发送、上限 1 MiB(否则
415/413);改状态的请求若 `Origin`(或 `Referer`)指向本站和 `trustedOrigins`
之外的站点,一律 403——浏览器跨站表单必带 Origin,cookie 因此无法被别的
网页盗用(两个头都没有的是非浏览器客户端,放行);SAML ACS 例外——它的
鉴权是签名断言本身;
预期内的 4xx 返回 `{error, code, params}` JSON——`code` 与 `params` 指明是哪种
失败(`src/wiki/shared/errors.ts`),`error` 是它的英文说明;意外失败返回带参考
id 的 500,服务端日志里能按 id 找到。

## 架构与磁盘状态

```
astro.config.ts ──WIKI=1──▶ inkbrush() 集成   (src/wiki/integration.ts)
   ├─ injectScript('page') → src/wiki/client/*   (把手/编辑器/AI/评论/分享界面;
   │                                              strings.ts = en/zh/de 字符串表)
   ├─ dev 中间件 /api/wiki/* → src/wiki/server/*   (ssrLoadModule——服务端代码
   │                                               也热更)
   └─ initWiki(root, { markdown }) → 注册表检查、站点 Markdown 钩子、
                                     收件箱监听器

src/lib/        与管线无关的库:markdown-syntax(方言)、markdown(处理器
                一行接入)、content-guard、rehype-wiki-blocks(块↔源码行号)、
                wikilinks、frontmatter-edit(只动顶层键的精确编辑)、
                syndication-bundle / -transform / -state / -git(单元、摘要、
                副本、提交规则,以及同步两边共用的 git 底层操作)
src/wiki/shared/  跨界类型 + locales.ts(语言注册表 + resolveLocales)
scripts/        check-content.mjs / check-language.mjs / check-wikilinks.mjs / check-dist.mjs——
                独立检查 CLI;
                syndication-gate.mjs——接收方的把关脚本,由其 CI 运行
```

编辑 = 改写 `<content.dir>` 下的源文件;Astro 内容热更新刷新页面。**文件即
数据库,git 即历史**——修订账本在其上再加一层块级审计。全部 CMS 状态住在
站点根的 `.wiki/`(git-ignored):

`.wiki/` 目录以 0700 创建、文件 0600——账本、评论与身份记录里有邮箱和角色。

```
.wiki/
  secret                    会话 HMAC 密钥(首次运行生成,0600)
  data/comments/<id>.ndjson 追加式评论(笔记 id 经 URL 编码)
  data/revisions.ndjson     修订账本
  data/inbox-sync.json      收件箱监听状态(内容哈希)
  data/shares.json          分享记录(含已撤销的,作审计)
  data/syndication/<peer>.git  对方内容仓库的 bare 部分克隆镜像
  share-dist/<build>/       快照用的 WIKI-free 构建缓存,每次构建一个目录
  share-dist.stamp          指明当前用哪一次构建;构建完整写完才成为当前
  tmp/                      临时目录(打包中的副本),用完即删
```

信任模型,直说:**入册即托付代码。**笔记是 Markdown/MDX——成员写的组件、
表达式、原生 HTML,站点构建和编辑器预览都会在与 CMS 同源的页面上执行。
这是 MDX wiki 的本性:把一个人加进注册表,就等于像信任提交者一样信任
此人,对管理员也一样。CMS 的权限分层(成员/管理员、分享创建者)管的是
它的 API,不管渲染后的内容能做什么。注册表保持短小、都是活人。

安全姿态:Claude 任务在临时工作副本里跑,文件工具限制在副本内、没有 shell
与网络工具,产出先过构建关再写入;评论 HTML 服务端消毒;笔记、附件、收件箱
的每个路径都解析到真实位置,必须留在 `content.dir` / `inbox.dir` 之内;写入
原子且进程内串行;OAuth 用 PKCE 加绑定浏览器的一次性 state,SAML 只接受
对本服务所发请求的响应;域名白名单默认拒绝;回跳地址有开放重定向防护;jwt
模式缺密钥拒绝启动;成员资格与角色每请求现查;来自外站 `Origin` 的
改动请求一律拒绝;请求体有上限;同步只经对方的 git 仓库和 CI 搬运内容,
两边各用各的凭据,不执行任何对方的代码。

## 生产部署

定案的形态是**读编分离**:「改完即生效」需要编译器常驻,而 Astro 的常驻
编译器形态就是 dev server——所以编辑机把它当成品来跑,读者永远碰不到它:

- **读者只见 `astro build` 产物**(nginx、对象存储、Pages……)。不开 WIKI
  的构建与纯静态基线逐字节一致——读者面上没有任何 dev 或 CMS 痕迹。
- **编辑机是授权写入面**:专属子域(不要挂在读者站的路径前缀下——dev
  server 的虚拟模块 URL 是根相对的,挂前缀必坏)、反代 TLS、
  `auth.dev: false` 换真实登录方式、内容检出放持久卷,`autocommit` +
  `autopush` 把每次保存送回内容仓,再由 CI 重建读者站。
- 一个 dev server 进程服务一个编辑团队:对同一篇笔记的写入在进程内按文件
  串行,同一块的并发保存会被 409 拒绝而不是覆盖;进程之间不互相协调:每个
  站只跑一个实例。几个站(以及人、流水线)可以推同一个内容仓:推送被顶回
  的保存先把 origin 合并进来再推一次;开着 `follow`(凡开 `autopush` 处默认
  开)时,检出每分钟收一次 origin 的新提交,工作站或流水线推来的笔记不重启
  编辑机就生效,只有站点的代码、依赖或部署件改了才需要重启。合并只更新
  origin 改过的文件,不覆盖还没提交的保存;本地与 origin 改了同几行时不合并,
  提交留在本地,之后每次推送都记一行 `[wiki autopush]`(之后每分钟记一行
  `[wiki follow]`),直到有人手动合并。

典型配法:

| | `auth.dev` | 登录方式 | `inbox.dir` |
|---|---|---|---|
| 个人本机 / 内网 | `true` | — | 你的 vault |
| 团队内网 wiki | `false` | Google OAuth 或 SAML | 视需要 |
| 公网静态站 + 私有编辑机 | `false` | 视需要 | 视需要 |

双服务骨架(静态读者站 + 编辑机:Dockerfile、compose 示例、一个负责克隆或
更新检出、安装本机配置与凭据并启动服务的 entrypoint)在本仓的
[`deploy/`](../deploy/README.md)。
