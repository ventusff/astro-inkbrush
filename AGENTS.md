# AGENTS.md — working on astro-inkbrush

Guidance for coding agents (and humans) contributing to this repo.

## What this is

astro-inkbrush is a **minimal CMS layer** for Astro delivered as one
integration: in-place block editing, block-level revision history and
revert, an AI bridge (rewrite / Q&A / translation via the `claude` CLI),
comments, and an Obsidian inbox importer. It manages *only* the CMS —
formatting, CSS, layout, shared components, rendering pipeline, routing and
deployment all belong to the consuming site. The one deliberate exception
is the **Markdown dialect and content guard** (`astro-inkbrush/markdown` +
`scripts/check-*.mjs`): what the editor accepts and what the page renders
must be a single grammar, so the parser rule set is defined here, once.

## How to run

The package doesn't run standalone in production — it activates inside a
consuming site's dev server. Two ways to work on it:

```bash
# 1. Inside the Inkstone garden — the demo site that consumes this package
#    (it vendors the engine as a git submodule; the garden's notes are the
#    engine's manual, under its /inkbrush/ chapters):
git clone --recurse-submodules https://github.com/ventusff/astro-inkstone
cd astro-inkstone && npm install && cd demo && npm install
npm run wiki          # WIKI=1 astro dev — CMS active
npm run build         # reading mode; output must be engine-free

# 2. The test suite (pure library modules, Node's native type stripping):
npm test
```

## The site-integration contract (changes here affect every consumer)

- `inkbrush({ markdown, onDuty })` integration: injects the client, mounts the
  `/api/wiki/*` middleware, runs server init. `markdown` carries the site's
  own remark/rehype plugins, its note-id → URL rule and its frontmatter
  schema (`frontmatter`: any Standard Schema — an `astro/zod` schema as it
  is), so the editor preview, the save-time validation and the AI gate
  render and refuse a note the way the page build does; `markdown.page`
  names the full page pipeline for the whole-note gates when the preview
  lists leave whole-note plugins (heading numbering) out. `onDuty`
  (`() => boolean`, omitted = always true) names the process that runs the
  background tasks — inbox importer, share follower, snapshot warmer — when
  several serve one `.wiki/` at once; each task asks it before every run.
  Dev-mode only; it must inject **nothing** outside WIKI
  mode — byte-identical builds are the hard line.
- `rehypeWikiBlocks`: sites add it (WIKI mode only) to their pipeline for
  block ↔ source-line mapping.
- `astro-inkbrush/markdown` → `markdownProcessor({ remarkPlugins,
  rehypePlugins, guard })`: the base of a site's Markdown pipeline
  (disables Astro's own GFM and re-mounts the dialect ahead of site
  plugins).
- `astro-inkbrush/wikilinks`: the single `[[wikilink]]` implementation
  (transform factory + resolver + the prose extractor built on the
  dialect's parser), pipeline-agnostic, shared by site rendering, editor
  preview, backlink indexes and the inbox importer. Pass `{ mdx: true }`
  when the source is MDX, or JSX-wrapped prose is masked as HTML.
  `astro-inkbrush/wikilinks/core` is its browser-safe half — grammar,
  resolver, the locale rule (`localePrefixOf`) and `wikilinkCandidates`,
  the editor's [[ completion (the resolver read backwards: the note's own
  language, another only by its spelled prefix; every spelling offered must
  resolve to its note from the source note — a unit test holds that
  round trip) — importing nothing beyond the browser-safe HTML entity
  table its recognizer reads character references with — and
  `astro-inkbrush/wiki-blocks`
  exports the block stamper alone: browser bundles (the playground, a
  site's browser-side preview) import these two, never the root or the
  full module.
- `astro-inkbrush/translation-contract` → `translationContract({ targetLang,
  rules })`: the translation contract (writing principles, invariants, the
  two rule tiers, the self-check) as prompt text. The CMS translate job is
  built from it — a unit test pins that prompt byte for byte — and external
  translators build theirs from the same parts. Pure strings, no imports.
- `scripts/check-content.mjs` / `scripts/check-wikilinks.mjs` /
  `scripts/check-dist.mjs`: standalone check CLIs that import the dialect
  and link rules from the package root. Given `--config`, the first two
  also mount the site's own plugins and resolver; without it they check
  the dialect and the guard only, and say so. Given `--frontmatter`,
  check-content also holds every file's frontmatter to the site's schema
  (a Standard Schema export, or a `({ z }) => schema` factory called with
  Astro's zod). Under an `i18n.config.json` (the translation sync service's
  declaration at the repository top, read by
  `src/lib/translation-declaration.ts`; a content root in no checkout with no
  declaration above it stops both checks with `OutsideCheckoutError`) check-content
  also requires named code fences and reads every source-language page for
  Chinese in the code the service copies into every language
  (`src/lib/code-language.ts`; `src/lib/code-comments.ts` reads code-block
  comments the way the service does, and the readable key and attribute
  lists match the service's). Its findings are warnings unless the
  `--config` module exports `codeLanguage` (`'error'`, or places such as
  `{ script: 'error' }`) to make them fail the check; `scripts/check-language.mjs`
  runs that check alone. Run by the sync service, check-content checks only
  the pages its batch writes, which it names in `TRANSLATION_SYNC_FILES`
  (one path per line, relative to the repository top): a page the batch
  does not write never decides the batch.
- `<meta name="inkbrush-note" content="<note id>">`: a note page declares
  its identity; the client never parses URLs. Optional
  `inkbrush-note-url` template for locale jumps.
- DOM slots (all optional): `[data-inkbrush-slot="account"]` for the
  account chip (the mounted chip itself carries
  `data-wiki-role="account"` — the stable client-side hook) (falls back to fixed top-right, tunable via
  `--wiki-chip-top/right`), `[data-inkbrush-slot="share"]` (required for
  the share button), `[data-inkbrush-slot="comments"]` for the comment
  section mount (falls back to a `.note-main .col` container),
  `[data-inkbrush-slot="frontmatter"]` on the element that renders the
  frontmatter (page head, meta strip) — the ✎ handle for the YAML block
  binds there (required: no slot, no frontmatter block).
- Syndication: a note reaches another inkbrush wiki only through that
  wiki's git repository — the origin pushes the unit (the note's
  directory under every locale prefix) as a commit on a staging branch
  `syndicate/<name>/<unit>`, the peer's CI runs
  `scripts/syndication-gate.mjs` (`prepare` → its own checks → `finish
  --ok|--fail`, bound to the pushed commit, with an origin allowlist),
  and a verdict is `<name>/<unit>.json` on the peer's protected
  `syndication-verdicts` branch: the checks' report narrowed to the unit
  (every failure, the unit's own warnings), read in the form the content
  checks print it, `src/lib/check-report.ts`. A receiving
  repository must carry the rulesets the manual names (the sender's
  credential may touch only `syndicate/**`, never `.github/**` or
  `_meta/**`).
  Two frontmatter fields are engine-defined and sites declare them in
  their schema: `syndication` (false, or per-peer field overrides) on an
  original, and `origin` (`wiki`, `revision`, `synced` — always the last
  key, stamped by the origin) on a copy. A unit whose root carries
  `origin` is read-only in the receiving wiki (423 on every edit route
  and in the write primitives). The `share` slot hosts a note's outward
  controls: the share button and the syndication chips.
- `inkbrush.config.ts` (site root, per-machine, gitignored) +
  `defineInkbrushConfig`: auth / identity / inbox / autocommit / autopush /
  follow / claude / content / share / syndication. CMS concerns only — no site
  business.
- `astro-inkbrush/session` → `currentUser(req)`: a **read-only** identity
  contract for sibling data planes in the same process. Read is exported;
  issuing, logout and provider flows never leave the package.
  Authorization decisions belong to the caller.

## Hard rules

- Every path the server touches — notes, assets, inbox files, AI job
  changes — is resolved through `server/paths.ts` and must stay inside its
  root; every write goes through `store.ts` (atomic, under the in-process
  lock). AI jobs never work in the project: they run in a `workspace.ts`
  copy against a start-of-job snapshot, their changes pass `validate.ts`
  plus a per-job postcondition (a block edit changes nothing in the note
  outside its block; a translation changes nothing but its target), and a file that changed in the project meanwhile
  refuses the whole application — a concurrent manual edit always wins.
- Child processes (claude jobs, snapshot builds) receive an allowlisted
  environment — deployment secrets never reach them. API responses never
  carry a member's email except to that member or an admin.

- Naming boundary: **inkbrush** is the component name (package,
  integration, config, meta tags, slots); **wiki** is the feature name
  (`WIKI=1`, `WIKI_*` env, `/api/wiki`, `.wiki/` state, UI copy). Keep
  them apart.
- The content directory (`config content.dir`) is the content repo's
  working tree: outside the CMS's own autocommit/autopush/follow, perform
  zero git operations there; never read, modify or commit `inbox/**`.
  Syndication's git work happens in its private bare mirrors under
  `.wiki/data/syndication/`, never in the content directory, and the
  peer's content is read there, never imported or executed.
- Zero static pollution is the bottom line: non-WIKI builds must not
  contain a single injected byte.
- The browser-local playground (`astro-inkbrush/playground`) is the one
  sanctioned exception, and only by a site's explicit opt-in: a DEMO build
  that imports it ships the block editor against an IndexedDB-backed
  transport — every edit stays in the visitor's browser, nothing reaches
  the repo or other visitors. It is never part of the integration, never
  injected, and consumer sites must not mount it. A build that does mount
  it also ships block stamps, each note page's own source (a JSON island in
  the head) and the index manifest (locales + note identities), and declares
  the shape to check-dist with `--playground`; default builds keep the full
  check and stay byte-identical.
- UI strings live in `src/wiki/client/strings.ts` (English, Chinese and
  German, selected by the page's `<html lang>`; a unit test holds the three
  tables to the same keys). The server reports every failure as a code with
  parameters (`src/wiki/shared/errors.ts`) beside its English line; the
  page words the code — add a code there, not a sentence in a route.
- Comments and documentation are English; the README and manual ship in
  English and Simplified Chinese — keep the pairs in sync. Commit
  messages: English, entirely — subject and body.

## Doc map

`README.md` / `README.zh-CN.md` (positioning + integration contract) ·
`docs/manual.md` / `docs/manual.zh-CN.md` (deployment-facing feature
manual) · `inkbrush.config.example.ts` (annotated config template) ·
`deploy/README.md` (the two-service deployment skeleton) ·
`scripts/syndication-gate.mjs` (its header documents the peer-side CLI)

## How to verify

```bash
npm test                                  # unit tests (node:test, native TS)
npm run typecheck                         # tsc --noEmit
```

Every browser a test, probe or script starts runs headless
(`--headless=new`, puppeteer's default) and never opens a window: the
machine it runs on is someone's desktop, and a window there takes their
mouse and keyboard.

The integration build — an Astro site consuming the engine, `check-dist`
over its output, the content CLIs over its notes — runs in the
astro-inkstone repository, whose demo garden vendors this engine.
