/**
 * Load test: start the host half of dsh-skill-manager inside a real Cordis
 * Context, the way the DSH loader starts bundle plugin rows, and exercise
 * the registered routes end to end against a temporary skill root.
 *
 * Run: node test/load.mjs
 */
import assert from 'node:assert/strict';
import { Context } from '/opt/dsh/node_modules/@deepseek-ai/cordis/lib/index.js';

const here = new URL('.', import.meta.url);
const fixtures = new URL('fixtures/', here);
const workspace = new URL('fixtures-workspace/', here);

import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
rmSync(fixtures, { recursive: true, force: true });
rmSync(workspace, { recursive: true, force: true });
mkdirSync(new URL('alpha/', fixtures), { recursive: true });
writeFileSync(new URL('alpha/SKILL.md', fixtures), [
  '---',
  'name: alpha',
  'description: "The alpha fixture skill."',
  'version: 1.2.3',
  'license: MIT',
  '---',
  '',
  '# Alpha',
  '',
  'Alpha instructions.',
  '',
].join('\n'));
writeFileSync(new URL('beta.md', fixtures), [
  '---',
  'name: beta',
  'description: The beta fixture skill.',
  '---',
  '',
  'Beta instructions.',
  '',
].join('\n'));
mkdirSync(workspace, { recursive: true });

const root = new Context();
const registeredRoutes = [];

// A minimal 'connection' service with the fetch registry the plugin injects,
// and a workspace registry stand-in for the per-workspace routes.
root.provide('connection', {
  fetch: {
    register: (route) => {
      registeredRoutes.push(route);
      return () => {};
    },
  },
});
root.provide('workspaceRegistry', {
  list: () => [{ id: 'w1', path: workspace.pathname, title: 'Fixture WS' }],
});

const host = await import(new URL('..', here) + 'index.js');

// This is exactly what the loader does: ctx.plugin(plugin, config).
let loadError = null;
const fiber = root.plugin(host, { skillsDir: fixtures.pathname });
try {
  await fiber.await();
} catch (error) {
  loadError = error;
}
assert.equal(loadError, null, `host plugin must load in real Cordis: ${loadError?.stack ?? ''}`);
assert.equal(registeredRoutes.length, 4, 'all routes registered through the real effect chain');

const call = async (endpoint, body) => {
  const route = registeredRoutes.find((entry) => entry.path === `/api/skill-manager/${endpoint}`);
  assert.notEqual(route, undefined, `/api/skill-manager/${endpoint} registered`);
  const init = body === undefined
    ? { method: 'GET' }
    : { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) };
  const response = await route.fetch(new Request(`http://x/api/skill-manager/${endpoint}`, init));
  return { status: response.status, json: await response.json().catch(() => undefined) };
};

// State lists both fixture skills as enabled and the workspace.
{
  const { status, json } = await call('state');
  assert.equal(status, 200);
  assert.equal(json.dir, fixtures.pathname);
  assert.equal(json.language, 'auto', 'language defaults to auto');
  assert.equal(json.disabledDir.endsWith('/.disabled'), true);
  assert.deepEqual(json.skills.map((skill) => [skill.name, skill.kind, skill.enabled]).sort(),
    [['alpha', 'bundle', true], ['beta', 'file', true]]);
  const alpha = json.skills.find((skill) => skill.name === 'alpha');
  assert.equal(alpha.description, 'The alpha fixture skill.');
  assert.equal(alpha.version, '1.2.3');
  assert.equal(alpha.license, 'MIT');
  assert.equal(alpha.files, 1);
  assert.ok(alpha.bytes > 0);
  assert.deepEqual(alpha.offIn, []);
  assert.deepEqual(json.workspaces, [{ path: workspace.pathname, title: 'Fixture WS', exists: true }]);
}

// Read returns the frontmatter-stripped body and the full description.
{
  const { status, json } = await call('read', { name: 'alpha' });
  assert.equal(status, 200);
  assert.equal(json.name, 'alpha');
  assert.equal(json.description, 'The alpha fixture skill.');
  assert.ok(json.body.includes('# Alpha'), 'body keeps the markdown');
  assert.ok(!json.body.includes('name: alpha'), 'frontmatter stripped');
}

// A global toggle round-trip through the same registration path.
{
  const { status, json } = await call('toggle', { name: 'alpha', enabled: false });
  assert.equal(status, 200);
  assert.deepEqual(json, { name: 'alpha', enabled: false });
  const after = (await call('state')).json;
  assert.equal(after.skills.find((skill) => skill.name === 'alpha').enabled, false);
}

// Per-workspace shadow: off writes the marker, state reports it, on removes it.
{
  const { status, json } = await call('workspace-toggle', { name: 'beta', workspace: workspace.pathname, off: true });
  assert.equal(status, 200);
  assert.deepEqual(json, { name: 'beta', workspace: workspace.pathname, off: true });
  const marker = new URL('.dsh/skills/beta/SKILL.md', workspace);
  const { readFile } = await import('node:fs/promises');
  const text = await readFile(marker, 'utf8');
  assert.ok(text.includes('disable-model-invocation: true'), 'shadow hides from the model');
  assert.ok(text.includes('user-invocable: false'), 'shadow hides from the user');
  const state = (await call('state')).json;
  const beta = state.skills.find((skill) => skill.name === 'beta');
  assert.deepEqual(beta.offIn, [workspace.pathname], 'state reports the override');

  const again = await call('workspace-toggle', { name: 'beta', workspace: workspace.pathname, off: true });
  assert.equal(again.status, 200, 're-off is idempotent');

  const back = await call('workspace-toggle', { name: 'beta', workspace: workspace.pathname, off: false });
  assert.equal(back.status, 200);
  const stateAfter = (await call('state')).json;
  assert.deepEqual(stateAfter.skills.find((skill) => skill.name === 'beta').offIn, [], 'override removed');
}

rmSync(fixtures, { recursive: true, force: true });
rmSync(workspace, { recursive: true, force: true });
console.log('load test passed');
