<h1 align="center">astro-inkbrush</h1>

<p align="center"><b>给 Astro 的极小 git-backed CMS——在页面上原地编辑你的静态站。</b></p>

<p align="center">
  <a href="https://github.com/ventusff/astro-inkbrush/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/ventusff/astro-inkbrush/actions/workflows/ci.yml/badge.svg"></a>
  <a href="LICENSE"><img alt="MIT license" src="https://img.shields.io/badge/license-MIT-2b2622"></a>
  <img alt="Astro 7" src="https://img.shields.io/badge/Astro-7-b6552e?logo=astro&logoColor=white">
</p>

<p align="center">
  <a href="https://ventusff.github.io/astro-inkbrush/"><b>在线示范笔记站&nbsp;→</b></a>
  &nbsp;·&nbsp;
  <a href="docs/manual.zh-CN.md">使用手册</a>
  &nbsp;·&nbsp;
  <a href="README.md">English</a>
</p>

<p align="center">
  <img alt="一张阅读态的笔记页,以及同一页面上某个块打开原地编辑器的样子" src=".github/assets/demo-preview.png" width="920">
</p>

**Inkbrush(笔)**给任意 Astro 站点叠加一层可选的编辑能力:鼠标悬到某个段落,
点 ✎,原地改 Markdown 源码,保存——页面原地换上新内容,开了 `autocommit` 的话改动即一次
git 提交。没有数据库、没有管理后台、没有独立的写作应用。内容文件始终是唯一
事实源,git 始终是历史。

它与 [**astro-inkstone**](https://github.com/ventusff/astro-inkstone)(砚)是
姊妹项目——一个纸墨质感的设计层。Inkbrush 只给自己的编辑 chrome 上样式(颜色
取自你页面的 token),不带任何页面样式与布局:接到你自己的站上用,或与
Inkstone 配套获得完整观感。**想看编辑器动起来的样子**——公式、表格、`[[双链]]`、
frontmatter 原地编辑,守门拒绝一次坏的保存——见
[Inkstone 的 README](https://github.com/ventusff/astro-inkstone/blob/main/README.zh-CN.md),
也可以直接在 [Inkstone 示范站](https://ventusff.github.io/astro-inkstone/zh/kitchen-sink/)
的浏览器里试。

## 特性

- ✏️ **原地块编辑** —— Wikipedia 式逐块编辑。CodeMirror 6、跑着你站点自己
  Markdown 插件的服务端实时预览、限定本篇语种的 `[[` 自动补全、乐观锁(别人改过的块会被
  拒绝,绝不覆盖),保存前先过整文件构建关——方言、内容守门、你的插件、
  MDX 编译——过不了就一个字节也不写。页面元信息(frontmatter)也是一个块,
  从页头进去按 YAML 改。MDX 笔记的块预览时按页面的方式渲出其中的组件;
  幻灯片上的块在停靠在幻灯片旁的面板里编辑,预览整张幻灯片;声明了参数
  (`data-inkbrush-props`)的组件,源码上方多一张参数表单。保存后不整页刷新:
  能接收新页面的组件(演示稿只换改动了的那几张)原地更新、停在原处,其余的
  刷新并保持滚动位置。
- 🕘 **块级修订史** —— 每次保存入账、各有唯一 id;逐块查看历史,块级改动
  一键回滚(导入、翻译这类整文件操作只入账备查,回滚走 git)。
- 🤖 **AI 协作** —— 改写某个块、就当前笔记提问、一键生成整篇笔记的另一语言
  版——经 `claude` CLI,进度实时流式展示。每个任务都在一份只含这篇笔记
  (以及你配置里点名的伴随文件)的临时工作副本里跑,文件工具被限制在副本内、
  没有 shell 与网络工具、环境变量按白名单给;结果先像手工保存一样过校验,
  而且只有任务期间没人动过这批文件才搬回项目——并发的手工编辑永远赢。
- 💬 **评论区** —— Markdown + 数学公式,服务端消毒,以 NDJSON 平文件存放在
  项目旁的 `.wiki/data/` 下;作者邮箱永不出服务端。
- 📥 **Obsidian 收件箱** —— 监听 vault 目录;新笔记自动转换导入(附件复制到
  笔记同目录、用相对路径引用,双链用页面同一套解析器解析,高亮保留)。
- 🔗 **双链** —— 一份 `[[wikilink]]` 实现,页面管线、编辑器预览、导入器三处
  共用:别名、锚点、语言镜像,解析不到时渲染死链标记而不是弄红构建。
- 🔐 **登录方式** —— 本地快速登录(默认只服务本机)、Google OAuth(PKCE、
  绑定浏览器的一次性 state)、Google Workspace SAML SSO(每个响应都必须对应
  本服务发出的请求);域名白名单一律默认拒绝;
  HMAC cookie 或 JWT 会话(可跨子域 SSO);可选的文件式成员注册表——开启后
  只有在册成员能编辑,只有管理员能管理名单。
- 📤 **分享** —— 把单篇笔记连同全部资源快照成静态包,经一个一下午就能
  实现的小网关 API 对外发布:凭密码、有链接就能看,或在一个可读地址上
  完全公开。
- 🔁 **同步到别的 wiki** —— 把一篇笔记(连同子页、演示、附件与译文)发布到
  另一个 inkbrush wiki,在那边作为一份指回原文的只读副本存在。两个 wiki 之间
  不通话:副本作为一个提交推到对方 git 仓库的暂存分支,对方自己的 CI 用引擎的
  把关脚本处理它——用对方自己的检查、检查的正是将要合入的那个提交——通过就
  推进已发布分支,不通过就写一条退回记录,原文这边读得到。分类值按对方的
  口径逐站映射,到那边会断的链接降级成文字并列出来;每一种状态(已同步、
  有更新、对方改过、待检查、被退回)都从对方仓库的 ref 推出来。
- 🧾 **有底线的 Markdown 方言** —— GFM + CJK 友好的强调解析,一处定义、
  三处共用(页面渲染、保存校验、编辑器预览);外加构建期**内容守门**:
  凡「写的和渲染的不一致」的静默变形——配不上对的 `*` `_` `~~`、吃掉正文的
  MDX 表达式、单行 `$$x$$`、KaTeX 渲不出的公式等——一律构建失败,
  精确到 file:line:column 并画出插标。
- 🩺 **检查 CLI** —— `check-content.mjs`(用方言、守门、以及传入 `--config`
  时你站点的插件真编译每个源文件;传入 `--frontmatter` 时,每个文件的
  frontmatter 还要在构建之前先过你的内容集合 schema;仓里有 `i18n.config.json`、
  页面由译文服务翻译时,每个代码块都要写明语言,原文页的代码里也不能有中文——
  服务把代码原样抄进每一种语言(从别的 wiki 同步来的只读副本没有原文页,译文归源站管);这份声明在仓根,所以检查在检出里跑,内容目录不在任何检出里就报错停下;由译文服务来跑时,只查这一批写到的页——服务在 `TRANSLATION_SYNC_FILES` 里列出它们——别处坏了的页挡不住这一批)、`check-language.mjs`(单跑最后这一项;这一项默认只报警告,`--config` 模块导出 `codeLanguage: 'error'` 才算错误)、`check-wikilinks.mjs`(死链或多义的
  `[[双链]]`、可疑锚点——解析器与解析规则直接取自库本体)与 `check-dist.mjs`
  (构建产物的死链、悬空锚点、语言段重复、`<a>` 嵌套、KaTeX 报错残留,以及
  任何 CMS 注入痕迹)。
- 🪶 **生产构建零残留** —— 本集成在 `astro dev` 之外什么都不做,
  `check-dist` 会让带了它任何字节的构建失败。
- 🧪 **纯浏览器体验场**(`astro-inkbrush/playground`)—— 只给 demo 站的
  显式可选面:同一套块编辑器跑在静态构建上,保存进访客自己的 IndexedDB。
  一切都不出浏览器;消费站永不挂载(挂载它的构建用
  `check-dist --playground` 自我声明)。

## 工作方式

```
读者   →  静态构建产物(astro build)——nginx、Pages、对象存储……
作者   →  同一个仓在编辑域名上跑 `WIKI=1 astro dev`
           └─ 保存 → git 提交(autocommit)→ 推送(autopush)→ CI 重建静态站
```

编辑器就是开着本集成的 Astro dev server:「改完即生效」的编辑面需要一个常驻的
编译器,dev server 恰好就是。会话、成员注册表与跨站请求检查让它配得上真实域名;
面向读者的站点永远不运行其中任何代码。双服务部署骨架(静态读者站 + 编辑机)
在本仓的 [`deploy/`](deploy/README.md)。

## 快速开始

示范站就是 [Inkstone 园地](https://ventusff.github.io/astro-inkstone/zh/):
本引擎自己的手册以「[编辑机](https://ventusff.github.io/astro-inkstone/zh/inkbrush/)」
合集的形式长在那里(共 18 种语言),那个站上的浏览器体验场跑的正是这个编辑器
(纯静态构建)。想真正动手编辑,把园地以编辑模式跑起来——它以 git submodule
的方式内置了本引擎:

```bash
git clone --recurse-submodules https://github.com/ventusff/astro-inkstone
cd astro-inkstone && npm install
cd demo && npm install
npm run wiki        # WIKI=1 astro dev → 打开站点,登录(本地登录),开始编辑
npm run build       # 阅读模式——顺便验证零残留
```

## 接入你的站点

三处改动,全部由一个环境变量把关(以 git submodule 引入本仓,依赖声明用
pnpm `workspace:*` 或 npm `file:`——本包按设计不发 npm):

```ts
// astro.config.ts
import { inkbrush, rehypeWikiBlocks } from 'astro-inkbrush';
import { markdownProcessor } from 'astro-inkbrush/markdown';

const WIKI_MODE = process.env.WIKI === '1' || process.env.WIKI === 'true';

const remarkPlugins = [/* 站点自己的 */];
const rehypePlugins = [/* 站点自己的 */];

export default defineConfig({
  markdown: {
    processor: markdownProcessor({
      remarkPlugins,
      rehypePlugins: [...rehypePlugins, ...(WIKI_MODE ? [rehypeWikiBlocks] : [])],
    }),
  },
  // 同一份插件交给 CMS:预览与保存校验就和页面渲染一模一样;urlFor 是
  // 「笔记 id → URL」规则——不传则引擎默认 `/${id}/`;frontmatter 是你的
  // 内容集合 schema——构建会拒绝的 frontmatter,保存时就被拒绝
  integrations: [...(WIKI_MODE ? [inkbrush({ markdown: { remarkPlugins, rehypePlugins, urlFor: (id) => `/notes/${id}/`, frontmatter: notesSchema } })] : [])],
});
```

```astro
<!-- 每个笔记页:告诉 CMS 这一页对应哪个笔记(路由完全归站点) -->
<meta name="inkbrush-note" content={noteId} />
```

```bash
cp <本包检出路径>/inkbrush.config.example.ts inkbrush.config.ts   # 可选,按机器配置
WIKI=1 astro dev
```

不写配置文件也能跑——默认只开本地登录,其余全关。登录方式、成员注册表、
收件箱、分享与全部配置项见[使用手册](docs/manual.zh-CN.md)。

## 三者分工

```
astro-inkbrush   笔——编辑:块级 CMS、修订史、评论、AI、收件箱、
                 Markdown 方言与内容守门
astro-inkstone   砚——观感:token、内容样式、组件、管线预设
                 (预设建立在本包方言之上)
你的站点         手——身份:布局、路由、内容、部署
```

Inkbrush 在 CMS 之外唯一多管的一件事是 **Markdown 方言**——编辑器接受的块
必须和页面渲染的一模一样,所以解析规则只在一处定义、处处共用。

## 许可

[MIT](LICENSE) © Jianfei Guo
