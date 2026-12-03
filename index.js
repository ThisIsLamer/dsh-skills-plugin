/**
 * Host half of dsh-skill-manager: an on/off switch for installed skills,
 * globally and per workspace.
 *
 * The managed root defaults to `$DSH_HOME/skills` — the user-level skill root
 * (rank 400) every session's `dsh-skill-filesystem` provider already scans
 * and watches. A skill is a directory bundle `<name>/SKILL.md` or a flat
 * `<name>.md` directly in that root.
 *
 * Global disable moves the entry into `<root>/.disabled/`; one level deeper,
 * the provider's strictly one-level discovery no longer sees it, so the skill
 * disappears from agent catalogs and the `/` menu. Enabling moves it back.
 *
 * Per-workspace disable uses the harness's own shadowing rules instead: the
 * project root `<workspace>/.dsh/skills` outranks the user root, so writing a
 * marker bundle there with both invocation flags off hides the skill inside
 * that workspace only, while every other workspace keeps it. The marker is a
 * plain SKILL.md whose description identifies dsh-skill-manager as its owner;
 * a workspace that already holds its own skill with the same name is never
 * touched. The provider's own directory watchers observe every move — no
 * restart involved.
 *
 * The browser half talks over authenticated Connection Fetch routes, all
 * answering JSON:
 *
 * - `GET  …/state`  answers `{ dir, disabledDir, workspaces, skills }` where
 *   each skill is `{ name, description, kind, enabled, version, license,
 *   userInvocable, modelInvocable, files, bytes, offIn, localIn }` and each
 *   workspace is `{ path, title, exists }`.
 * - `POST …/read` `{ name }` answers `{ name, description, body }` — the
 *   instruction file's frontmatter-stripped body, for the details popup.
 * - `POST …/toggle` `{ name, enabled }` moves one skill between the root and
 *   the `.disabled` area and answers `{ name, enabled }`.
 * - `POST …/workspace-toggle` `{ name, workspace, off }` writes or removes
 *   the per-workspace shadow and answers `{ name, workspace, off }`.
 *
 * Validation is strict: `name` must be the kebab-case entry name (which is
 * also the safe path component), `enabled`/`off` must be booleans, the
 * workspace must be an existing absolute directory, and the target side must
 * not already hold an entry with the same name. A failed validation answers
 * `{ error, message }` with status 400/404/409.
 */

import { mkdir, readdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

export const inject = ['connection'];

// No Config schema and no runtime dependencies: the package installs from a
// plain git checkout with no registry access. The options are read
// defensively in apply().
//
//   skillsDir — absolute path of the managed skill root
//               (row `config` key; empty or absent means $DSH_HOME/skills).
//   language  — the page's own language: 'auto' (follow the harness UI
//               locale; the UI itself ships English and Chinese only),
//               or 'en' | 'ru' | 'zh' to render the plugin's page and popup
//               in that language regardless of the UI locale.

const ROUTE_PREFIX = '/api/skill-manager';
const DISABLED_DIR = '.disabled';

/** Entry names are kebab-case; this is also the path-safety guard. */
const NAME_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const NAME_MAX = 100;
const DESCRIPTION_MAX = 400;
/** The details popup shows the full description, less aggressively capped. */
const FULL_DESCRIPTION_MAX = 2_000;
/** Frontmatter is parsed from the first 64 KiB of the instruction file only. */
const META_READ_MAX = 65_536;
/** The details popup body is capped to keep one huge skill from flooding it. */
const BODY_MAX = 512 * 1_024;
/** Walking a bundle for the file count and size stops beyond this many entries. */
const WALK_MAX = 5_000;
/** Loose boolean grammar of the DSH skill frontmatter invocation keys. */
const TRUE_WORDS = new Set(['true', 'yes', 'on', '1']);
const FALSE_WORDS = new Set(['false', 'no', 'off', '0']);
/** The shadow bundle's description; also how ownership is recognized. */
const SHADOW_DESCRIPTION = 'Disabled in this workspace by dsh-skill-manager.';

/** A request failure the browser maps to localized text through `code`. */
class HttpError extends Error {
  constructor(status, code, message) {
    super(message ?? code);
    this.status = status;
    this.code = code;
  }
}

/** The plugin's own page language: 'auto' or one of the shipped dicts. */
function normalizeLanguage(value) {
  return typeof value === 'string' && ['en', 'ru', 'zh'].includes(value) ? value : 'auto';
}

export function apply(ctx, config) {
  const configured = (config?.skillsDir ?? '').trim();
  const root = configured !== '' ? configured : join(process.env.DSH_HOME ?? '.', 'skills');
  const language = normalizeLanguage(config?.language);
  console.info('skill-manager: host half active', { root, language });
  // Workspaces come from the host's workspace registry when present; the
  // plugin still loads (with an empty list) without it.
  const workspaceList = () => {
    const registry = ctx.get?.('workspaceRegistry');
    try {
      return registry?.list() ?? [];
    } catch {
      return [];
    }
  };
  const manager = new SkillRoot(root, join(root, DISABLED_DIR), workspaceList, language);
  ctx.effect(() => () => manager.dispose(), 'skill-manager: storage');

  const routes = [
    ['state', 'GET', (request) => manager.state()],
    ['read', 'POST', (request) => readJson(request, (body) => manager.read(body))],
    ['toggle', 'POST', (request) => readJson(request, (body) => manager.toggle(body))],
    ['workspace-toggle', 'POST', (request) => readJson(request, (body) => manager.workspaceToggle(body))],
  ];
  for (const [endpoint, method, handle] of routes) {
    const path = `${ROUTE_PREFIX}/${endpoint}`;
    ctx.effect(() => ctx.connection.fetch.register({
      path,
      methods: [method],
      requestBody: 'buffered',
      fetch: (request) => respond(handle, request),
    }), `skill-manager: ${path}`);
  }
}

/** Run one route handler, turning failures into a JSON `{ error, message }` body. */
async function respond(handle, request) {
  try {
    return await handle(request);
  } catch (error) {
    if (error instanceof HttpError) {
      return Response.json({ error: error.code, message: error.message }, { status: error.status });
    }
    console.error('skill-manager: request failed', error);
    return Response.json({ error: 'io', message: error instanceof Error ? error.message : String(error) }, { status: 500 });
  }
}

/** Parse a JSON request body (any shape), then hand it to `handle`. */
async function readJson(request, handle) {
  let body;
  try {
    body = await request.json();
  } catch {
    throw new HttpError(400, 'bad-request', 'the request body is not JSON');
  }
  if (body === null || typeof body !== 'object' || Array.isArray(body)) {
    throw new HttpError(400, 'bad-request', 'the request body must be a JSON object');
  }
  return handle(body);
}

/** Validate and return the kebab-case skill entry name from a request body. */
function requireName(body) {
  const name = typeof body?.name === 'string' ? body.name.trim() : '';
  if (name === '' || name.length > NAME_MAX || !NAME_RE.test(name)) {
    throw new HttpError(400, 'invalid', 'name must be the kebab-case skill entry name');
  }
  return name;
}

// ---------------------------------------------------------------------------
// The managed skill root
// ---------------------------------------------------------------------------

class SkillRoot {
  constructor(root, disabledRoot, workspaceList, language = 'auto') {
    this.root = root;
    this.disabledRoot = disabledRoot;
    this.workspaceList = workspaceList;
    this.language = language;
  }

  dispose() {
    // Nothing to release: every operation is a plain awaited filesystem call.
  }

  /** The complete listing: enabled skills, disabled skills, workspaces, overrides. */
  async state() {
    const workspaces = this.workspaces().map((workspace) => ({
      path: workspace.path,
      title: workspace.title ?? workspace.path,
      exists: false,
    }));
    await Promise.all(workspaces.map(async (workspace) => {
      workspace.exists = await isDirectory(workspace.path);
    }));
    workspaces.sort((a, b) => a.title.localeCompare(b.title) || a.path.localeCompare(b.path));

    const [on, off] = await Promise.all([
      this.list(this.root, true),
      this.list(this.disabledRoot, false),
    ]);
    const skills = [...on, ...off].sort((a, b) => a.name.localeCompare(b.name));
    await Promise.all(skills.map(async (skill) => {
      skill.offIn = [];
      skill.localIn = [];
      for (const workspace of workspaces) {
        const status = await this.workspaceStatus(workspace.path, skill.name);
        if (status === 'off') skill.offIn.push(workspace.path);
        else if (status === 'local') skill.localIn.push(workspace.path);
      }
    }));
    return Response.json({ dir: this.root, disabledDir: this.disabledRoot, language: this.language, workspaces, skills }, { headers: { 'cache-control': 'no-store' } });
  }

  /** The workspace registry's records, deduplicated by path. */
  workspaces() {
    const seen = new Set();
    const out = [];
    for (const workspace of this.workspaceList()) {
      if (typeof workspace?.path !== 'string' || workspace.path === '' || seen.has(workspace.path)) continue;
      seen.add(workspace.path);
      out.push(workspace);
    }
    return out;
  }

  /** The frontmatter-stripped instruction body, for the details popup. */
  async read(body) {
    const name = requireName(body);
    const located = (await this.locate(this.root, name)) ?? (await this.locate(this.disabledRoot, name));
    if (located === undefined) {
      throw new HttpError(404, 'not-found', `the skill "${name}" is neither enabled nor disabled`);
    }
    let text;
    try {
      text = await readFile(located.file, 'utf8');
    } catch (error) {
      throw new HttpError(500, 'io', `the skill file could not be read: ${error?.message ?? error}`);
    }
    const frontmatter = parseFrontmatter(text.slice(0, META_READ_MAX));
    const description = typeof frontmatter.description === 'string'
      ? frontmatter.description.trim().replace(/\s+/g, ' ').slice(0, FULL_DESCRIPTION_MAX)
      : '';
    let bodyText = stripFrontmatter(text);
    if (bodyText.length > BODY_MAX) bodyText = `${bodyText.slice(0, BODY_MAX)}\n\n… (${bodyText.length - BODY_MAX} more characters truncated)`;
    return Response.json({ name, description, body: bodyText }, { headers: { 'cache-control': 'no-store' } });
  }

  /** Move one skill between the root and the `.disabled` area. */
  async toggle(body) {
    const name = requireName(body);
    if (typeof body?.enabled !== 'boolean') {
      throw new HttpError(400, 'invalid', 'enabled must be a boolean');
    }
    const fromRoot = body.enabled ? this.disabledRoot : this.root;
    const toRoot = body.enabled ? this.root : this.disabledRoot;

    const located = await this.locate(fromRoot, name);
    if (located === undefined) {
      throw new HttpError(404, 'not-found', body.enabled
        ? `the skill "${name}" is not in the disabled area`
        : `the skill "${name}" is not in the managed root`);
    }
    const { kind, source } = located;
    const target = join(toRoot, kind === 'bundle' ? name : `${name}.md`);
    // Either form of the name on the target side is a conflict: the skill
    // registry deduplicates by name, so a leftover twin would shadow the move.
    for (const candidate of [join(toRoot, name), join(toRoot, `${name}.md`)]) {
      if (await exists(candidate)) {
        throw new HttpError(409, 'conflict', `an entry named "${name}" already exists on the target side`);
      }
    }
    await mkdir(toRoot, { recursive: true });
    await rename(source, target);
    return Response.json({ name, enabled: body.enabled });
  }

  /** Write or remove the per-workspace shadow bundle for one skill. */
  async workspaceToggle(body) {
    const name = requireName(body);
    const workspace = typeof body?.workspace === 'string' ? body.workspace.trim() : '';
    if (workspace === '' || !workspace.startsWith('/') || workspace.includes('..')) {
      throw new HttpError(400, 'invalid', 'workspace must be an absolute directory path');
    }
    if (typeof body?.off !== 'boolean') {
      throw new HttpError(400, 'invalid', 'off must be a boolean');
    }
    if (!(await isDirectory(workspace))) {
      throw new HttpError(404, 'no-workspace', 'the workspace folder does not exist');
    }

    const status = await this.workspaceStatus(workspace, name);
    if (status === 'local') {
      throw new HttpError(409, 'local-conflict', `that workspace holds its own local skill "${name}"; remove or rename it there first`);
    }
    const bundle = join(workspace, '.dsh', 'skills', name);
    if (body.off) {
      if (status === 'off') return Response.json({ name, workspace, off: true });
      await mkdir(bundle, { recursive: true });
      await writeFile(join(bundle, 'SKILL.md'), shadowFile(name));
      return Response.json({ name, workspace, off: true });
    }
    if (status === 'none') return Response.json({ name, workspace, off: false });
    await rm(bundle, { recursive: true, force: true });
    return Response.json({ name, workspace, off: false });
  }

  /**
   * One workspace's relationship to a skill name: `'off'` when our shadow
   * hides it there, `'local'` when the workspace holds its own skill with
   * that name, `'none'` otherwise.
   */
  async workspaceStatus(workspace, name) {
    const skillsDir = join(workspace, '.dsh', 'skills');
    const file = join(skillsDir, name, 'SKILL.md');
    if (await isFile(file)) {
      const meta = await readMeta(file);
      return meta.description === SHADOW_DESCRIPTION ? 'off' : 'local';
    }
    if (await isFile(join(skillsDir, `${name}.md`))) return 'local';
    return 'none';
  }

  /**
   * Find one skill entry in a directory: the bundle directory first, then the
   * flat markdown file. Returns `{ kind, source, file }` or `undefined`.
   */
  async locate(dir, name) {
    const bundle = join(dir, name);
    const file = join(bundle, 'SKILL.md');
    if (await isFile(file)) return { kind: 'bundle', source: bundle, file };
    const flat = join(dir, `${name}.md`);
    if (await isFile(flat)) return { kind: 'file', source: flat, file: flat };
    return undefined;
  }

  /** Scan one directory level for skill entries and enrich them with frontmatter. */
  async list(dir, enabled) {
    let entries;
    try {
      entries = await readdir(dir, { withFileTypes: true });
    } catch (error) {
      if (error?.code === 'ENOENT' || error?.code === 'ENOTDIR') return [];
      throw error;
    }
    const found = [];
    for (const entry of entries) {
      if (entry.name.startsWith('.')) continue;
      if (entry.isDirectory()) {
        const file = join(dir, entry.name, 'SKILL.md');
        if (!(await isFile(file))) continue;
        found.push({ name: entry.name, kind: 'bundle', file, dir: join(dir, entry.name) });
      } else if (entry.isFile() && entry.name.endsWith('.md')) {
        found.push({ name: entry.name.slice(0, -3), kind: 'file', file: join(dir, entry.name), dir: null });
      }
    }
    const skills = await Promise.all(found.map(async (item) => {
      const meta = await readMeta(item.file);
      const size = item.dir === null ? await fileSize(item.file) : await walkSize(item.dir);
      return {
        name: item.name,
        description: meta.description,
        declaredName: meta.declaredName,
        kind: item.kind,
        enabled,
        version: meta.version,
        license: meta.license,
        userInvocable: meta.userInvocable,
        modelInvocable: meta.modelInvocable,
        files: size.files,
        bytes: size.bytes,
      };
    }));
    return skills;
  }
}

// ---------------------------------------------------------------------------
// Frontmatter (best-effort, display only — discovery owns the real validation)
// ---------------------------------------------------------------------------

/**
 * Read the display fields from the YAML frontmatter of an instruction file.
 * Only simple top-level `key: value` lines are understood; anything nested,
 * folded, or malformed degrades to missing values rather than failing the
 * listing.
 */
async function readMeta(file) {
  let text;
  try {
    text = await readFile(file, 'utf8');
  } catch {
    return {};
  }
  const frontmatter = parseFrontmatter(text.slice(0, META_READ_MAX));
  const declared = typeof frontmatter.name === 'string' ? frontmatter.name.trim() : '';
  return {
    declaredName: declared !== '' && NAME_RE.test(declared) ? declared : undefined,
    description: typeof frontmatter.description === 'string'
      ? frontmatter.description.trim().replace(/\s+/g, ' ').slice(0, DESCRIPTION_MAX)
      : '',
    version: typeof frontmatter.version === 'string' ? frontmatter.version.trim().slice(0, 40) : undefined,
    license: typeof frontmatter.license === 'string' ? frontmatter.license.trim().slice(0, 60) : undefined,
    userInvocable: parseBool(frontmatter['user-invocable']),
    modelInvocable: (() => {
      const disabled = parseBool(frontmatter['disable-model-invocation']);
      return disabled === undefined ? undefined : !disabled;
    })(),
  };
}

/** `true`/`false` through the loose DSH grammar; anything else is `undefined`. */
function parseBool(value) {
  if (typeof value !== 'string') return undefined;
  const word = value.trim().toLowerCase();
  if (TRUE_WORDS.has(word)) return true;
  if (FALSE_WORDS.has(word)) return false;
  return undefined;
}

/** Extract the block between the first `---` markers and parse flat `key: value` lines. */
function parseFrontmatter(text) {
  const match = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text);
  if (match === null) return {};
  const out = {};
  for (const line of match[1].split(/\r?\n/)) {
    if (line.startsWith(' ') || line.startsWith('-') || line.startsWith('#') || line.trim() === '') continue;
    const at = line.indexOf(':');
    if (at <= 0) continue;
    const key = line.slice(0, at).trim();
    let value = line.slice(at + 1).trim();
    if (value.length >= 2 && ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'")))) {
      value = value.slice(1, -1);
    }
    if (value !== '') out[key] = value;
  }
  return out;
}

/** Everything after the closing frontmatter marker, unchanged otherwise. */
function stripFrontmatter(text) {
  const match = /^---\r?\n[\s\S]*?\r?\n---\r?\n?/.exec(text);
  return match === null ? text : text.slice(match[0].length);
}

/** The marker bundle written into a workspace to shadow one skill there. */
function shadowFile(name) {
  return [
    '---',
    `name: ${name}`,
    `description: ${SHADOW_DESCRIPTION}`,
    'disable-model-invocation: true',
    'user-invocable: false',
    '---',
    '',
    `This folder intentionally shadows the user-level skill "${name}" inside this`,
    'workspace only. It is managed by the Skill Manager: switch the skill back on',
    'there, or delete this folder, to restore it.',
    '',
  ].join('\n');
}

// ---------------------------------------------------------------------------
// Small filesystem helpers
// ---------------------------------------------------------------------------

async function isFile(path) {
  try {
    return (await stat(path)).isFile();
  } catch {
    return false;
  }
}

async function isDirectory(path) {
  try {
    return (await stat(path)).isDirectory();
  } catch {
    return false;
  }
}

async function exists(path) {
  try {
    await stat(path);
    return true;
  } catch (error) {
    if (error?.code === 'ENOENT') return false;
    throw error;
  }
}

async function fileSize(path) {
  try {
    return { files: 1, bytes: (await stat(path)).size };
  } catch {
    return { files: 0, bytes: 0 };
  }
}

/** Count files and total size of a bundle directory, bounded by WALK_MAX. */
async function walkSize(dir) {
  let files = 0;
  let bytes = 0;
  const queue = [dir];
  while (queue.length > 0 && files < WALK_MAX) {
    const current = queue.shift();
    let entries;
    try {
      entries = await readdir(current, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of entries) {
      const path = join(current, entry.name);
      if (entry.isDirectory()) queue.push(path);
      else if (entry.isFile()) {
        files += 1;
        try {
          bytes += (await stat(path)).size;
        } catch {
          // A file that vanishes mid-walk simply does not count.
        }
      }
    }
  }
  return { files, bytes };
}
