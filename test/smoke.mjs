/**
 * Smoke test for dsh-skill-manager: exercises both halves in plain Node.
 *
 * - Host: applies the plugin against a fake Cordis ctx, then drives the
 *   registered routes with real Request/Response objects through the full
 *   scenario (read, global toggle, per-workspace shadow, errors, conflicts,
 *   missing root).
 * - Client: loads the browser factory, runs apply() against fake slots/
 *   locale ctx with a stubbed fetch, renders the Skills page with a
 *   miniature hooks-capable React stand-in, opens the details popup, and
 *   flips both a workspace switch and the global switch end to end.
 *
 * Run: node test/smoke.mjs
 */
import assert from 'node:assert/strict';

const here = new URL('.', import.meta.url);
const root = new URL('..', here);
const fixtures = new URL('fixtures/', here);
const workspace = new URL('fixtures-workspace/', here);

// ---------------------------------------------------------------------------
// Host half
// ---------------------------------------------------------------------------

import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
rmSync(fixtures, { recursive: true, force: true });
rmSync(workspace, { recursive: true, force: true });
mkdirSync(new URL('alpha/', fixtures), { recursive: true });
writeFileSync(new URL('alpha/SKILL.md', fixtures), '---\nname: alpha\ndescription: "The alpha fixture skill."\nversion: 1.2.3\nlicense: MIT\n---\n\n# Alpha\n\nAlpha.\n');
writeFileSync(new URL('beta.md', fixtures), '---\nname: beta\ndescription: The beta fixture skill.\nuser-invocable: true\n---\n\nBeta.\n');
mkdirSync(new URL('.disabled/delta/', fixtures), { recursive: true });
writeFileSync(new URL('.disabled/delta/SKILL.md', fixtures), '---\nname: delta\ndescription: A disabled fixture.\n---\n\nDelta.\n');
mkdirSync(new URL('sub/nested/', fixtures), { recursive: true });
writeFileSync(new URL('sub/nested/SKILL.md', fixtures), '---\nname: nested\ndescription: Too deep; must not appear.\n---\n\nNested.\n');
writeFileSync(new URL('unscanned.txt', fixtures), 'not a skill');
mkdirSync(workspace, { recursive: true });

const registered = [];
const fakeCtx = {
  config: { skillsDir: fixtures.pathname },
  effect: (fn) => { fn(); return () => {}; },
  get: (name) => (name === 'workspaceRegistry'
    ? { list: () => [{ id: 'w1', path: workspace.pathname, title: 'Fixture WS' }] }
    : undefined),
  connection: {
    fetch: {
      register: (route) => {
        registered.push(route);
        return () => {};
      },
    },
  },
};

const host = await import(new URL('index.js', root));
host.apply(fakeCtx, { skillsDir: fixtures.pathname, language: 'ru' });

const routes = new Map(registered.map((route) => [route.path, route]));
const PREFIX = '/api/skill-manager';
assert.equal(routes.size, 4, 'all routes registered');

const call = async (endpoint, body) => {
  const route = routes.get(`${PREFIX}/${endpoint}`);
  const init = body === undefined
    ? { method: 'GET' }
    : { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) };
  const response = await route.fetch(new Request(`http://host${PREFIX}/${endpoint}`, init));
  const json = await response.json().catch(() => undefined);
  return { status: response.status, json };
};

// Initial state: alpha + beta enabled, delta disabled, nested/ignored.
{
  const { status, json } = await call('state');
  assert.equal(status, 200);
  assert.deepEqual(json.skills.map((skill) => [skill.name, skill.enabled]),
    [['alpha', true], ['beta', true], ['delta', false]], 'sorted listing, nested dir ignored');
  const alpha = json.skills.find((skill) => skill.name === 'alpha');
  assert.equal(alpha.description, 'The alpha fixture skill.');
  assert.equal(alpha.version, '1.2.3');
  assert.equal(alpha.license, 'MIT');
  assert.equal(alpha.files, 1);
  assert.ok(alpha.bytes > 0);
  assert.equal(json.skills.find((skill) => skill.name === 'beta').userInvocable, true);
  assert.deepEqual(json.workspaces, [{ path: workspace.pathname, title: 'Fixture WS', exists: true }]);
  assert.equal(json.dir, fixtures.pathname);
  assert.equal(json.language, 'ru', 'language option passes through state');
}

// Read: frontmatter stripped, description and markdown body kept.
{
  const { status, json } = await call('read', { name: 'alpha' });
  assert.equal(status, 200);
  assert.equal(json.description, 'The alpha fixture skill.');
  assert.ok(json.body.includes('# Alpha'));
  assert.ok(!json.body.includes('name: alpha'));
  const missing = await call('read', { name: 'nope' });
  assert.equal(missing.status, 404);
  const traversal = await call('read', { name: '../../etc/passwd' });
  assert.equal(traversal.status, 400);
}

// Disable the bundle skill: it moves into .disabled.
{
  const { status, json } = await call('toggle', { name: 'alpha', enabled: false });
  assert.equal(status, 200);
  assert.deepEqual(json, { name: 'alpha', enabled: false });
  assert.equal(existsSync(new URL('.disabled/alpha/SKILL.md', fixtures)), true, 'bundle moved');
  const { json: after } = await call('state');
  assert.equal(after.skills.find((skill) => skill.name === 'alpha').enabled, false);
  // The globally disabled skill is still readable (the popup reads it).
  const read = await call('read', { name: 'alpha' });
  assert.equal(read.status, 200, 'disabled skill still readable');
}

// Re-enable: it moves back.
{
  const { status } = await call('toggle', { name: 'alpha', enabled: true });
  assert.equal(status, 200);
  assert.equal(existsSync(new URL('alpha/SKILL.md', fixtures)), true, 'bundle restored');
}

// Flat file skills toggle by rename.
{
  await call('toggle', { name: 'beta', enabled: false });
  assert.equal(existsSync(new URL('.disabled/beta.md', fixtures)), true, 'flat file moved');
  await call('toggle', { name: 'beta', enabled: true });
  assert.equal(existsSync(new URL('beta.md', fixtures)), true, 'flat file restored');
}

// Validation errors.
{
  const traversal = await call('toggle', { name: '../../etc', enabled: false });
  assert.equal(traversal.status, 400, 'path traversal refused');
  assert.equal(traversal.json.error, 'invalid');
  const missing = await call('toggle', { name: 'nope', enabled: false });
  assert.equal(missing.status, 404, 'unknown skill refused');
  assert.equal(missing.json.error, 'not-found');
  const again = await call('toggle', { name: 'alpha', enabled: true });
  assert.equal(again.status, 404, 'nothing to move from the disabled side');
  assert.equal(again.json.error, 'not-found');
  const badFlag = await call('toggle', { name: 'alpha', enabled: 'yes' });
  assert.equal(badFlag.status, 400);
}

// Conflict: the target side already holds the name.
{
  mkdirSync(new URL('.disabled/beta/', fixtures), { recursive: true });
  writeFileSync(new URL('.disabled/beta/SKILL.md', fixtures), '---\nname: beta\ndescription: Squatter.\n---\n');
  const conflict = await call('toggle', { name: 'beta', enabled: false });
  assert.equal(conflict.status, 409, 'target name already taken');
  assert.equal(conflict.json.error, 'conflict');
  rmSync(new URL('.disabled/beta/', fixtures), { recursive: true, force: true });
}

// Per-workspace shadow lifecycle.
{
  const off = await call('workspace-toggle', { name: 'beta', workspace: workspace.pathname, off: true });
  assert.equal(off.status, 200);
  assert.deepEqual(off.json, { name: 'beta', workspace: workspace.pathname, off: true });
  assert.equal(existsSync(new URL('.dsh/skills/beta/SKILL.md', workspace)), true, 'marker written');
  const state = (await call('state')).json;
  assert.deepEqual(state.skills.find((skill) => skill.name === 'beta').offIn, [workspace.pathname]);
  const idempotent = await call('workspace-toggle', { name: 'beta', workspace: workspace.pathname, off: true });
  assert.equal(idempotent.status, 200, 're-off is idempotent');
  const on = await call('workspace-toggle', { name: 'beta', workspace: workspace.pathname, off: false });
  assert.equal(on.status, 200);
  assert.equal(existsSync(new URL('.dsh/skills/beta/', workspace)), false, 'marker removed');
  const stateAfter = (await call('state')).json;
  assert.deepEqual(stateAfter.skills.find((skill) => skill.name === 'beta').offIn, []);
}

// A workspace's own local skill is never touched.
{
  mkdirSync(new URL('.dsh/skills/beta/', workspace), { recursive: true });
  writeFileSync(new URL('.dsh/skills/beta/SKILL.md', workspace), '---\nname: beta\ndescription: Locally owned.\n---\n');
  const state = (await call('state')).json;
  assert.deepEqual(state.skills.find((skill) => skill.name === 'beta').localIn, [workspace.pathname], 'local copy reported');
  const refused = await call('workspace-toggle', { name: 'beta', workspace: workspace.pathname, off: true });
  assert.equal(refused.status, 409, 'local copy never overwritten');
  assert.equal(refused.json.error, 'local-conflict');
  rmSync(new URL('.dsh/skills/', workspace), { recursive: true, force: true });
}

// Workspace validation.
{
  const relative = await call('workspace-toggle', { name: 'beta', workspace: 'workspace/x', off: true });
  assert.equal(relative.status, 400, 'relative path refused');
  const missingDir = await call('workspace-toggle', { name: 'beta', workspace: '/workspace/does-not-exist', off: true });
  assert.equal(missingDir.status, 404, 'missing workspace refused');
  assert.equal(missingDir.json.error, 'no-workspace');
}

// Malformed body.
{
  const route = routes.get(`${PREFIX}/toggle`);
  const badJson = await route.fetch(new Request(`http://host${PREFIX}/toggle`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: '{not json',
  }));
  assert.equal(badJson.status, 400, 'malformed body refused');
  assert.equal((await badJson.json()).error, 'bad-request');
}

// A missing managed root is a valid empty state.
{
  const routes2 = [];
  host.apply({ ...fakeCtx, connection: { fetch: { register: (route) => { routes2.push(route); return () => {}; } } } },
    { skillsDir: new URL('missing-root/', fixtures).pathname });
  const state = routes2.find((route) => route.path === `${PREFIX}/state`);
  const response = await state.fetch(new Request(`http://host${PREFIX}/state`));
  assert.equal(response.status, 200);
  assert.deepEqual((await response.json()).skills, [], 'missing root lists empty');
}

console.log('host half: OK');

// ---------------------------------------------------------------------------
// Client half: miniature hooks React + popup + switch flips
// ---------------------------------------------------------------------------

const source = await import('node:fs').then((fs) => fs.promises.readFile(new URL('client.js', root), 'utf8'));

function createMiniReact() {
  const instances = new Map(); // component key path -> { states, effects }
  let instance = null;
  let hookIndex = 0;
  let dirty = false;

  const flatten = (children) => children.flat(4).filter((child) => child !== null && child !== undefined && child !== false && child !== true);

  const React = {
    createElement: (type, props, ...children) => ({ type, props: props ?? {}, children: flatten(children) }),
    useState: (init) => {
      const slot = instance.states[hookIndex] ?? { value: typeof init === 'function' ? init() : init };
      instance.states[hookIndex] = slot;
      hookIndex += 1;
      return [slot.value, (next) => {
        const value = typeof next === 'function' ? next(slot.value) : next;
        if (value !== slot.value) { slot.value = value; dirty = true; }
      }];
    },
    useCallback: (fn) => { hookIndex += 1; return fn; },
    useEffect: (fn, deps) => {
      const slot = instance.effects[hookIndex] ?? { deps: undefined };
      instance.effects[hookIndex] = slot;
      hookIndex += 1;
      const changed = slot.deps === undefined || deps === undefined || deps.some((dep, i) => dep !== slot.deps[i]);
      slot.deps = deps;
      if (changed) instance.pendingEffects.push(fn);
    },
  };

  function render(node, path) {
    if (node === null || node === undefined || node === false || node === true) return null;
    if (typeof node === 'string' || typeof node === 'number') return node;
    if (Array.isArray(node)) return node.map((child, i) => render(child, `${path}/${i}`));
    if (typeof node.type === 'function') {
      const key = `${path}:${node.type.name}:${node.props.key ?? ''}`;
      const prev = instances.get(key) ?? { states: [], effects: [], pendingEffects: [] };
      prev.pendingEffects = [];
      instances.set(key, prev);
      const saved = instance;
      const savedIndex = hookIndex;
      instance = prev;
      hookIndex = 0;
      const output = node.type(node.props);
      instance = saved;
      hookIndex = savedIndex;
      const effects = prev.pendingEffects.slice();
      prev.pendingEffects = [];
      const result = render(output, key);
      for (const effect of effects) effect();
      return result;
    }
    return { ...node, children: render(node.children, path) };
  }

  return {
    React,
    renderRoot(element) {
      dirty = false;
      const tree = render(element, 'root');
      return { tree };
    },
  };
}

// Stubbed browser environment.
const loaderCalls = [];
const windowStub = {
  __ModuleLoader__: { load: (entry) => loaderCalls.push(entry) },
  localStorage: {},
  addEventListener: () => {},
  removeEventListener: () => {},
};
globalThis.window = windowStub;
globalThis.document = {
  createElement: () => ({ textContent: '', remove() {} }),
  head: { append() {} },
  baseURI: 'http://test/',
};
globalThis.localStorage = windowStub.localStorage;

const run = new Function('window', 'document', 'localStorage', 'globalThis', source);
run(windowStub, globalThis.document, windowStub.localStorage, globalThis);
assert.equal(loaderCalls.length, 1, 'one module registered');
assert.equal(loaderCalls[0].id, 'dsh-skill-manager');

const mini = createMiniReact();

// A stubbed ui-primitives: Switch records its props, icons render as marks.
// No MarkdownText stub: the plugin must render markdown on its own.
const ui = {
  Switch: function Switch(props) {
    return { type: 'Switch', props, children: [] };
  },
  IconSparkleRegular: function IconSparkleRegular() { return { type: 'IconSparkle', props: {}, children: [] }; },
  IconRefreshOutlineRegular: function IconRefreshOutlineRegular() { return { type: 'IconRefresh', props: {}, children: [] }; },
  IconCloseOutlineRegular: function IconCloseOutlineRegular() { return { type: 'IconClose', props: {}, children: [] }; },
};

const clientExports = loaderCalls[0].factory((name) => {
  if (name === 'react') return mini.React;
  if (name === '@deepseek-ai/dsh-client-ui-primitives') return ui;
  throw new Error(`unexpected require: ${name}`);
});
assert.deepEqual(clientExports.inject, ['slots', 'locale'], 'client injects slots and locale');

// Fake client ctx: capture slot registrations.
const localeDicts = [];
const slotFactories = [];
const slotRegistrations = [];
const fakeClientCtx = {
  effect: (fn) => { fn(); return () => {}; },
  locale: {
    register: (ns, dicts) => { localeDicts.push([ns, dicts]); return () => {}; },
    bind: (ns) => (key, params) => {
      const dict = localeDicts.find(([name]) => name === ns)[1].en;
      let text = dict[key] ?? key;
      if (params !== undefined) for (const [name, value] of Object.entries(params)) text = text.replaceAll(`{${name}}`, String(value));
      return text;
    },
  },
  slots: {
    inject: (slotName, factory) => { slotFactories.push({ slotName, factory }); return () => {}; },
    register: (options, component) => { slotRegistrations.push({ options, component }); return () => {}; },
  },
};
clientExports.apply(fakeClientCtx);
// The shell invokes each inject factory; do the same so register() runs.
for (const { factory } of slotFactories) factory();

assert.equal(localeDicts.length, 1, 'dictionaries registered');
const sidebar = slotRegistrations.find((entry) => entry.options.name === 'sidebar.panellist');
assert.notEqual(sidebar, undefined, 'sidebar entry registered');
assert.equal(sidebar.options.id, 'skill-manager');
assert.equal(sidebar.options.order, 12, 'sidebar entry sits under Tasks (11)');

const main = slotRegistrations.find((entry) => entry.options.name === 'main');
assert.notEqual(main, undefined, 'main panel registered');
assert.equal(main.options.key, 'skill-manager');

// A stubbed fetch answering the host-shaped payloads. The workspace-toggle
// endpoint mutates the stubbed state, so a close-and-reopen must observe it.
const stubOff = new Set();
const fetchLog = [];
globalThis.fetch = async (url, init) => {
  fetchLog.push({ url: String(url), method: init?.method ?? 'GET', body: init?.body });
  if (String(url).endsWith('/state')) {
    return Response.json({
      dir: '/x/skills',
      disabledDir: '/x/skills/.disabled',
      language: 'ru',
      workspaces: [{ path: '/ws/one', title: 'One', exists: true }],
      skills: [
        { name: 'alpha', description: 'Alpha skill.', kind: 'bundle', enabled: true, version: '1.0', files: 3, bytes: 2048, offIn: [...stubOff], localIn: [] },
        { name: 'beta', description: 'Beta skill.', kind: 'file', enabled: false, files: 1, bytes: 512, offIn: [], localIn: [] },
      ],
    });
  }
  if (String(url).endsWith('/read')) {
    return Response.json({
      name: 'alpha',
      description: 'Alpha skill, full text.',
      body: [
        '# Alpha',
        '',
        'Some **bold** and `code` and a [link](https://example.com).',
        '',
        '- one',
        '- two',
        '  - nested',
        '',
        '```js',
        'const x = 1;',
        '```',
        '',
        '| a | b |',
        '| --- | --- |',
        '| 1 | 2 |',
      ].join('\n'),
    });
  }
  if (String(url).endsWith('/workspace-toggle')) {
    const body = JSON.parse(init.body);
    if (body.off) stubOff.add(body.workspace); else stubOff.delete(body.workspace);
    return Response.json(body);
  }
  if (String(url).endsWith('/toggle')) {
    return Response.json(JSON.parse(init.body));
  }
  return Response.json({ error: 'io' }, { status: 500 });
};

// Render the page and let the load effect settle.
const props = main.options.inject();
const settle = async () => { for (let i = 0; i < 8; i++) await new Promise((resolve) => setImmediate(resolve)); };
let tree = mini.renderRoot(mini.React.createElement(main.component, props)).tree;
await settle();
tree = mini.renderRoot(mini.React.createElement(main.component, props)).tree;
await settle();

// Collect nodes from the tree by predicate.
const collect = (nodes, out, test) => {
  for (const node of Array.isArray(nodes) ? nodes : [nodes]) {
    if (node === null || node === undefined) continue;
    if (Array.isArray(node)) { collect(node, out, test); continue; }
    if (test(node)) out.push(node);
    collect(node.children ?? [], out, test);
  }
};
const switches = [];
collect(tree, switches, (node) => node.type === 'Switch');
assert.equal(switches.length, 2, 'one switch per skill');
assert.deepEqual(switches.map((entry) => [entry.props.checked, entry.props.disabled]), [[true, false], [false, false]], 'alpha on, beta off');

// The language override renders the page in the configured language.
const headings1 = [];
collect(tree, headings1, (node) => node.type === 'h1');
const textOfNode = (node) => {
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (node === null || node === undefined) return '';
  if (Array.isArray(node)) return node.map(textOfNode).join('');
  if (typeof node.children === 'string') return node.children;
  return (node.children ?? []).map(textOfNode).join('');
};
assert.equal(textOfNode(headings1[0]), 'Скилы', 'page title follows the language option');

// Clicking the alpha row opens the popup: description, workspace switch, markdown body.
const rows = [];
collect(tree, rows, (node) => typeof node.props?.className === 'string' && node.props.className.includes('smp-row') && node.props.role === 'button');
assert.equal(rows.length, 2, 'rows are clickable');
rows[0].props.onClick();
await settle();
tree = mini.renderRoot(mini.React.createElement(main.component, props)).tree;
await settle();
// The read promise resolves during the settle above; render once more with detail.
tree = mini.renderRoot(mini.React.createElement(main.component, props)).tree;
await settle();

const textOf = (node) => {
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (node === null || node === undefined) return '';
  if (Array.isArray(node)) return node.map(textOf).join('');
  if (typeof node.children === 'string') return node.children;
  return (node.children ?? []).map(textOf).join('');
};
const headings = [];
collect(tree, headings, (node) => node.type === 'h2');
assert.equal(headings.length, 1, 'markdown heading rendered');
assert.equal(textOf(headings[0]), 'Alpha', 'heading text');
const strongs = [];
collect(tree, strongs, (node) => node.type === 'strong');
assert.equal(textOf(strongs[0]), 'bold', 'bold rendered');
const codes = [];
collect(tree, codes, (node) => node.type === 'code' && node.children.length > 0);
assert.equal(textOf(codes[0]), 'code', 'inline code rendered');
const links = [];
collect(tree, links, (node) => node.type === 'a');
assert.equal(links[0].props.href, 'https://example.com', 'link rendered');
const pres = [];
collect(tree, pres, (node) => node.type === 'pre');
assert.ok(textOf(pres[0]).includes('const x = 1;'), 'code fence rendered');
const uls = [];
collect(tree, uls, (node) => node.type === 'ul');
assert.equal(uls.length, 2, 'list and nested list rendered');
const tables = [];
collect(tree, tables, (node) => node.type === 'table');
assert.equal(tables.length, 1, 'table rendered');
const tds = [];
collect(tree, tds, (node) => node.type === 'td');
assert.equal(textOf(tds[1]), '2', 'table cell rendered');

const dialogSwitches = [];
collect(tree, dialogSwitches, (node) => node.type === 'Switch');
// Two list switches behind the overlay, then the popup's workspace + global switches.
assert.equal(dialogSwitches.length, 4, 'list switches + workspace + global switch');
const workspaceSwitch = dialogSwitches[2];
const globalSwitch = dialogSwitches[3];
assert.equal(workspaceSwitch.props.checked, true, 'workspace switch reflects availability');

// Flip the workspace switch: the client POSTs workspace-toggle, flips the
// switch locally, and refreshes the page state behind the popup.
const stateFetchesBefore = fetchLog.filter((entry) => entry.url.endsWith('/state')).length;
workspaceSwitch.props.onChange(false);
await settle();
tree = mini.renderRoot(mini.React.createElement(main.component, props)).tree;
await settle();
const wsCall = fetchLog.find((entry) => entry.url.endsWith('/workspace-toggle'));
assert.notEqual(wsCall, undefined, 'workspace toggle request sent');
assert.deepEqual(JSON.parse(wsCall.body), { name: 'alpha', workspace: '/ws/one', off: true });
const wsSwitchesAfter = [];
collect(tree, wsSwitchesAfter, (node) => node.type === 'Switch');
assert.equal(wsSwitchesAfter[2].props.checked, false, 'workspace switch flipped locally');
assert.ok(fetchLog.filter((entry) => entry.url.endsWith('/state')).length > stateFetchesBefore,
  'state reloaded after the workspace toggle');

// Close the popup, then reopen it: the persisted override must show without
// a page reload (the dialog reads the live record from the refreshed state).
const closeButtons = [];
collect(tree, closeButtons, (node) => node.type === 'button' && (node.props['aria-label'] === 'Close' || node.props['aria-label'] === 'Закрыть'));
assert.ok(closeButtons.length > 0, 'dialog close button present');
closeButtons[0].props.onClick();
await settle();
tree = mini.renderRoot(mini.React.createElement(main.component, props)).tree;
await settle();
let reopenedHeadings = [];
collect(tree, reopenedHeadings, (node) => node.type === 'h2');
assert.equal(reopenedHeadings.length, 0, 'popup closed');

const rowsForReopen = [];
collect(tree, rowsForReopen, (node) => typeof node.props?.className === 'string' && node.props.className.includes('smp-row') && node.props.role === 'button');
rowsForReopen[0].props.onClick();
await settle();
tree = mini.renderRoot(mini.React.createElement(main.component, props)).tree;
await settle();
tree = mini.renderRoot(mini.React.createElement(main.component, props)).tree;
await settle();
reopenedHeadings = [];
collect(tree, reopenedHeadings, (node) => node.type === 'h2');
assert.equal(reopenedHeadings.length, 1, 'popup reopened');
const reopenedSwitches = [];
collect(tree, reopenedSwitches, (node) => node.type === 'Switch');
// List switches first, then the popup's workspace + global switches.
const reopenedWorkspaceSwitch = reopenedSwitches[2];
assert.equal(reopenedWorkspaceSwitch.props.checked, false, 'reopened popup shows the persisted workspace override');

// The global footer switch POSTs toggle and closes the popup.
reopenedSwitches[3].props.onChange(false);
await settle();
tree = mini.renderRoot(mini.React.createElement(main.component, props)).tree;
await settle();
const globalCall = fetchLog.filter((entry) => entry.url.endsWith('/toggle')).at(-1);
assert.notEqual(globalCall, undefined, 'global toggle request sent');
assert.deepEqual(JSON.parse(globalCall.body), { name: 'alpha', enabled: false });
const headingsAfter = [];
collect(tree, headingsAfter, (node) => node.type === 'h2');
assert.equal(headingsAfter.length, 0, 'popup closed after the global toggle');

rmSync(fixtures, { recursive: true, force: true });
rmSync(workspace, { recursive: true, force: true });
console.log('client half: OK');
console.log('smoke test passed');
