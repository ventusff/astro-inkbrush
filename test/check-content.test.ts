/**
 * check-content: the frontmatter checks (YAML errors, ` #` truncation,
 * CRLF accepted), the dialect + guard compile for md and mdx, --math, the
 * site plugin module loaded through --config, and the block-stamp check —
 * over test/fixtures/content and test/fixtures/site-config*.
 */
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { checkContent, checkFrontmatter, globToRe, loadSiteConfig, main } from '../scripts/check-content.mjs';
import { codeLanguageSeverity } from '../src/lib/code-language.ts';

const CONTENT = fileURLToPath(new URL('./fixtures/content', import.meta.url));
const SITE_CONFIG = fileURLToPath(new URL('./fixtures/site-config.ts', import.meta.url));

type Findings = Map<string, string[]>;
const byFile = (findings: { file: string; problems: string[] }[]): Findings =>
  new Map(findings.map((f) => [f.file, f.problems]));

test('globs: **, * and {a,b}', () => {
  const re = globToRe('**/index.{md,mdx}');
  assert.ok(re.test('index.md'));
  assert.ok(re.test('a/b/index.mdx'));
  assert.equal(re.test('a/b/readme.md'), false);
  assert.ok(globToRe('cards/*.md').test('cards/x.md'));
  assert.equal(globToRe('cards/*.md').test('cards/sub/x.md'), false);
});

test('frontmatter: a YAML error and ` #` truncation are findings; CRLF and quoted values are not', () => {
  assert.deepEqual(checkFrontmatter('---\r\ntitle: "ok: #1, fine"\r\n---\r\nbody'), []);
  assert.deepEqual(checkFrontmatter('no frontmatter\n---\ntitle: x # y\n---'), []);
  const truncated = checkFrontmatter('---\ntitle: deploy #3 checklist\nok: "quoted # kept"\n---');
  assert.equal(truncated.length, 1);
  assert.match(truncated[0]!, /^frontmatter line 2: .*"deploy"/);
  const invalid = checkFrontmatter('\n---\ntitle: [unclosed\n---');
  assert.equal(invalid.length, 1);
  assert.match(invalid[0]!, /^frontmatter line \d+: YAML [A-Z_]+ — /);
});

test('without --config: dialect + guard, YAML findings, docs/ skipped, CRLF accepted', async () => {
  const { checked, findings } = await checkContent(CONTENT);
  assert.equal(checked, 9);
  const f = byFile(findings);
  assert.deepEqual([...f.keys()].sort(), ['bad-yaml/index.md', 'guard/index.mdx', 'math/index.mdx', 'truncated/index.md']);
  assert.match(f.get('guard/index.mdx')![0]!, /`\*\*` is unpaired/);
  assert.match(f.get('bad-yaml/index.md')![0]!, /^frontmatter line \d+: YAML/);
  assert.equal(f.get('truncated/index.md')!.length, 2);
  // without remark-math the formula's braces are MDX expressions
  assert.match(f.get('math/index.mdx')![0]!, /closing brace/);
});

test('--math mounts remark-math: the broken formula becomes a KaTeX finding', async () => {
  const f = byFile((await checkContent(CONTENT, { math: true })).findings);
  assert.match(f.get('math/index.mdx')![0]!, /KaTeX cannot render/);
});

test('--config mounts the site plugins after the dialect, remark then rehype', async () => {
  const site = await loadSiteConfig(SITE_CONFIG);
  assert.equal(site.remarkPlugins.length, 1);
  assert.equal(site.rehypePlugins.length, 1);
  const f = byFile((await checkContent(CONTENT, { site })).findings);
  assert.deepEqual(f.get('forbidden/index.md'), ['site plugin: FORBIDDEN is not allowed']);
  assert.deepEqual(f.get('rehype/index.md'), ['site rehype plugin: headings stop at h5']);
  // the guard still runs ahead of the site plugins
  assert.match(f.get('guard/index.mdx')![0]!, /`\*\*` is unpaired/);
});

test('--glob and --skip narrow the file set', async () => {
  const only = await checkContent(CONTENT, { globs: ['good/*.md', 'crlf/index.md'] });
  assert.equal(only.checked, 2);
  assert.deepEqual(only.findings, []);
  const skipped = await checkContent(CONTENT, { skip: ['guard', 'math/'] });
  assert.equal(skipped.checked, 7);
});

test('the block map is verified: footnotes and raw HTML pass, an unreachable block is a finding', async () => {
  const clean = await checkContent(CONTENT, { globs: ['footnotes/index.md'] });
  assert.deepEqual(clean.findings, []);
  const site = await loadSiteConfig(fileURLToPath(new URL('./fixtures/site-config-unstamped.mjs', import.meta.url)));
  const f = byFile((await checkContent(CONTENT, { site, globs: ['good/index.md'] })).findings);
  assert.match(f.get('good/index.md')![0]!, /^block stamps: <div> has no source range/);
});

test('a trailing valued option is a usage error', async () => {
  for (const argv of [[CONTENT, '--config'], [CONTENT, '--glob'], ['--skip']]) {
    assert.equal(await main(argv), 2);
  }
});

test('a nonexistent root and an empty corpus fail; --allow-empty accepts only the latter', async () => {
  const missing = join(tmpdir(), 'inkbrush-no-such-root');
  assert.equal(await main([missing]), 1);
  assert.equal(await main([missing, '--allow-empty']), 1);
  const empty = mkdtempSync(join(tmpdir(), 'inkbrush-empty-'));
  try {
    mkdirSync(join(empty, '.git'));
    assert.equal(await main([empty]), 1);
    assert.equal(await main([empty, '--allow-empty']), 0);
  } finally {
    rmSync(empty, { recursive: true, force: true });
  }
});

test('the walker follows symlinks only inside the root and terminates on cycles', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'inkbrush-content-'));
  const outside = mkdtempSync(join(tmpdir(), 'inkbrush-elsewhere-'));
  try {
    mkdirSync(join(dir, '.git'));
    mkdirSync(join(outside, 'leak'));
    writeFileSync(join(outside, 'leak', 'index.md'), 'text with an `**` unpaired marker\n');
    mkdirSync(join(dir, 'note'));
    writeFileSync(join(dir, 'note', 'index.md'), 'clean\n');
    symlinkSync(dir, join(dir, 'zloop'));
    symlinkSync(outside, join(dir, 'zout'));
    const { checked, findings } = await checkContent(dir);
    // the out-of-root symlink is not scanned: its bad note is neither
    // checked nor a finding, and the cycle terminates
    assert.equal(checked, 1);
    assert.deepEqual(findings, []);
  } finally {
    rmSync(dir, { recursive: true, force: true });
    rmSync(outside, { recursive: true, force: true });
  }
});

test('a config module without plugin lists is accepted; a non-array list is rejected', async () => {
  const empty = await loadSiteConfig(fileURLToPath(new URL('./fixtures/site-config-empty.mjs', import.meta.url)));
  assert.deepEqual(empty.remarkPlugins, []);
  assert.deepEqual(empty.rehypePlugins, []);
  await assert.rejects(loadSiteConfig(fileURLToPath(new URL('./fixtures/site-config-bad.mjs', import.meta.url))), /must be an array/);
});

const FRONTMATTER = fileURLToPath(new URL('./fixtures/frontmatter', import.meta.url));
const SCHEMA = fileURLToPath(new URL('./fixtures/frontmatter-schema.ts', import.meta.url));

test('--frontmatter: every file\'s mapping must satisfy the schema; an absent block is {}; a YAML error is not doubled', async () => {
  const { loadFrontmatterSchema } = await import('../src/lib/frontmatter-schema.ts');
  const frontmatter = await loadFrontmatterSchema(SCHEMA);
  const { checked, findings } = await checkContent(FRONTMATTER, { frontmatter });
  assert.equal(checked, 4);
  const f = byFile(findings);
  assert.deepEqual([...f.keys()].sort(), ['bad-yaml/index.md', 'no-block/index.md', 'too-many/index.md']);
  assert.match(f.get('too-many/index.md')![0]!, /^frontmatter sources: /);
  assert.match(f.get('too-many/index.md')![1]!, /^frontmatter tags\[1\]: /);
  assert.match(f.get('no-block/index.md')![0]!, /^frontmatter title: /);
  // the unparseable block is one YAML finding, not a YAML finding plus a schema finding on {}
  assert.equal(f.get('bad-yaml/index.md')!.length, 1);
  assert.match(f.get('bad-yaml/index.md')![0]!, /YAML/);
  // without the schema only the YAML error remains
  assert.deepEqual([...byFile((await checkContent(FRONTMATTER)).findings).keys()], ['bad-yaml/index.md']);
});

test('--frontmatter on the CLI: findings fail the run; an unloadable schema module is a usage error', async () => {
  assert.equal(await main([FRONTMATTER, '--frontmatter', SCHEMA]), 1);
  assert.equal(await main([FRONTMATTER, '--glob', 'ok/index.md', '--frontmatter', SCHEMA]), 0);
  assert.equal(await main([FRONTMATTER, '--frontmatter', fileURLToPath(new URL('./fixtures/frontmatter-schema-none.mjs', import.meta.url))]), 2);
  assert.equal(await main([FRONTMATTER, '--frontmatter']), 2);
});

test('the report — per-file findings and the summary line — goes to stdout; usage errors stay on stderr', async () => {
  const { execFile } = await import('node:child_process');
  const { promisify } = await import('node:util');
  const run = async (...args: string[]): Promise<{ code: number; stdout: string; stderr: string }> => {
    try {
      const { stdout, stderr } = await promisify(execFile)(process.execPath, [fileURLToPath(new URL('../scripts/check-content.mjs', import.meta.url)), ...args]);
      return { code: 0, stdout, stderr };
    } catch (err) {
      const e = err as { code?: number; stdout?: string; stderr?: string };
      return { code: e.code ?? 1, stdout: e.stdout ?? '', stderr: e.stderr ?? '' };
    }
  };
  const findings = await run(CONTENT, '--glob', 'bad-yaml/index.md', '--glob', 'good/index.md');
  assert.equal(findings.code, 1);
  assert.match(findings.stdout, /✗ bad-yaml\/index\.md/);
  assert.match(findings.stdout, /1\/2 files have problems/);
  assert.doesNotMatch(findings.stderr, /files have problems|✗ bad-yaml/);
  const usage = await run(CONTENT, '--glob');
  assert.equal(usage.code, 2);
  assert.match(usage.stderr, /requires a value/);
  assert.equal(usage.stdout, '');
});

test('a repo that declares translation sync (i18n.config.json at its root) needs every code fence to name its language', async () => {
  const repo = mkdtempSync(join(tmpdir(), 'check-content-fences-'));
  try {
    mkdirSync(join(repo, '.git'));
    mkdirSync(join(repo, 'src/docs/setup'), { recursive: true });
    writeFileSync(join(repo, 'src/docs/setup/index.md'), '# Setup\n\n```\nnpm ci\n```\n');
    assert.deepEqual((await checkContent(join(repo, 'src/docs'))).findings, []);
    writeFileSync(join(repo, 'i18n.config.json'), '{}');
    const f = byFile((await checkContent(join(repo, 'src/docs'))).findings);
    assert.match(f.get('setup/index.md')![0]!, /names no language/);
  } finally {
    rmSync(repo, { recursive: true, force: true });
  }
});

test('a checkout without .git still finds the translation-sync declaration at its top; with neither, the check stops', async () => {
  const repo = mkdtempSync(join(tmpdir(), 'check-content-fences-nogit-'));
  try {
    mkdirSync(join(repo, 'src/docs/setup'), { recursive: true });
    writeFileSync(join(repo, 'src/docs/setup/index.md'), '# Setup\n\n```\nnpm ci\n```\n');
    assert.equal(await main([join(repo, 'src/docs')]), 2);
    writeFileSync(join(repo, 'i18n.config.json'), '{}');
    const f = byFile((await checkContent(join(repo, 'src/docs'))).findings);
    assert.match(f.get('setup/index.md')?.[0] ?? '', /names no language/);
  } finally {
    rmSync(repo, { recursive: true, force: true });
  }
});

/** a repository whose pages the sync service translates: zh at the root, en under en/ */
function translatedRepo(pages: Record<string, string>): string {
  const repo = mkdtempSync(join(tmpdir(), 'check-content-code-language-'));
  mkdirSync(join(repo, '.git'));
  writeFileSync(
    join(repo, 'i18n.config.json'),
    JSON.stringify({ locales: ['zh', 'en', 'de'], units: [{ kind: 'pages', root: 'src/docs', file: '{id}/index.mdx', layout: 'prefix' }] }),
  );
  for (const [path, text] of Object.entries(pages)) {
    mkdirSync(join(repo, 'src/docs', path, '..'), { recursive: true });
    writeFileSync(join(repo, 'src/docs', path), text);
  }
  return repo;
}

const CODE_IN_CHINESE = "export const NAMES = { a: '甲' };\n\n看 `runs/<运行>/`。\n\n```sh\nls <目录>\n```\n";

test('a source-language page\'s code is read for Chinese: warnings by default, findings where the site raises them; the copies are not read', async () => {
  const repo = translatedRepo({ 'run/index.mdx': CODE_IN_CHINESE, 'en/run/index.mdx': CODE_IN_CHINESE, 'clean/index.mdx': '正文。\n\n```text\n文字\n```\n' });
  try {
    const quiet = await checkContent(join(repo, 'src/docs'));
    assert.deepEqual(quiet.findings, []);
    assert.deepEqual(quiet.warnings.map((w) => [w.file, w.warnings.length]), [['run/index.mdx', 3]]);
    const raised = { remarkPlugins: [], rehypePlugins: [], codeLanguage: codeLanguageSeverity({ script: 'error', 'code-block': 'error' }) };
    const { findings, warnings, codeLanguagePlaces } = await checkContent(join(repo, 'src/docs'), { site: raised });
    assert.deepEqual(findings.map((f) => f.file), ['run/index.mdx']);
    assert.equal(findings[0]!.problems.length, 2);
    assert.match(findings[0]!.problems[0]!, /^1:\d+ {2}Chinese in the page's script: export const NAMES = \{ a: '甲' \};$/);
    assert.match(findings[0]!.problems[1]!, /^6:5 {2}Chinese in a sh code block outside its comments: ls <目录>$/);
    assert.deepEqual(warnings, [{ file: 'run/index.mdx', warnings: ['3:10  Chinese in inline code: 看 `runs/<运行>/`。'] }]);
    assert.deepEqual([...codeLanguagePlaces].sort(), ['code-block', 'inline-code', 'script']);
  } finally {
    rmSync(repo, { recursive: true, force: true });
  }
});

test('warnings alone pass the run; the report lists them and says what to write instead', async () => {
  const repo = translatedRepo({ 'run/index.mdx': '看 `runs/<运行>/`。\n' });
  try {
    const out: string[] = [];
    const log = console.log;
    console.log = (...args: unknown[]) => void out.push(args.join(' '));
    let code: number;
    try {
      code = await main([join(repo, 'src/docs')]);
    } finally {
      console.log = log;
    }
    const report = out.join('\n');
    assert.equal(code, 0);
    assert.match(report, /⚠ run\/index\.mdx\n {2}1:10 {2}Chinese in inline code: 看 `runs\/<运行>\/`。/);
    assert.match(report, /1 warning in 1 file \(listed, not failing the run\)/);
    assert.match(report, /inline code: a placeholder is an English word/);
    assert.match(report, /✓ 1 files pass \(.* \+ code language\)/);
  } finally {
    rmSync(repo, { recursive: true, force: true });
  }
});

test('under the sync service only the pages its batch writes are checked; a broken page it does not write decides nothing', async () => {
  const repo = translatedRepo({ 'run/index.mdx': '表里写了 <位置>。\n', 'en/run/index.mdx': 'Written as `<position>`.\n' });
  const listed = process.env.TRANSLATION_SYNC_FILES;
  const log = console.log;
  const run = async (files: string[]): Promise<number> => {
    process.env.TRANSLATION_SYNC_FILES = files.join('\n');
    console.log = () => {};
    try {
      return await main([join(repo, 'src/docs')]);
    } finally {
      console.log = log;
    }
  };
  try {
    assert.equal(await run(['src/docs/en/run/index.mdx', 'src/i18n/en.json']), 0);
    assert.equal(await run(['src/i18n/en.json']), 0);
    assert.equal(await run(['src/docs/run/index.mdx']), 1);
    delete process.env.TRANSLATION_SYNC_FILES;
    console.log = () => {};
    try {
      assert.equal(await main([join(repo, 'src/docs')]), 1);
    } finally {
      console.log = log;
    }
  } finally {
    if (listed === undefined) delete process.env.TRANSLATION_SYNC_FILES;
    else process.env.TRANSLATION_SYNC_FILES = listed;
    rmSync(repo, { recursive: true, force: true });
  }
});
