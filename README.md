# dsh-skills-plugin

**English** | [Русский](README.ru.md)

**Skills page for the DeepSeek Harness Web GUI** — a **Skills** sidebar button
(right under the plugin area) listing installed agent skills, with a global
on/off switch per skill, a details popup, and per-workspace availability
control.

![Skills page](docs/screenshot-skills.png)

## Features

- **Skill list** from the user skill root (`$DSH_HOME/skills`) — name,
  description, kind (folder/file), version, license, file count, size.
- **Global on/off toggle** — switching off moves the skill bundle into
  `<root>/.disabled/`, where the harness's one-level discovery no longer sees
  it: the skill instantly disappears from the model catalog and the `/` menu,
  with no restart. Switching on moves it back.
- **Details popup** — click a skill for its metadata, the full description,
  and the rendered SKILL.md instructions (headings, lists, tables, code
  blocks — rendered by the plugin's own dependency-free markdown renderer).
- **Per-workspace availability** — switching off writes a marker bundle into
  `<workspace>/.dsh/skills/<name>/`, which outranks the user root, so the
  skill is hidden **inside that workspace only**; every other workspace keeps
  it. A workspace's own local skill with the same name is never touched (it
  gets a "local copy" badge instead).

![Details popup](docs/screenshot-popup.png)

The plugin has no runtime dependencies: it installs from a plain git checkout
with no npm registry access. Every change is picked up live by the skill
provider's directory watcher — agent catalogs update on the session's next
step.

## Installation

### Through the Web GUI

1. Open **Plugins** in the left sidebar.
2. **Add plugin** → enter `ThisIsLamer/dsh-skills-plugin`
   (or the full address `https://github.com/ThisIsLamer/dsh-skills-plugin`).
3. Wait for the installation to finish → **Enable now**.
4. Refresh the page (F5) — **Skills** appears in the sidebar.

### Manually through the profile

In your profile's `package.json` (for example `$DSH_HOME/profiles/web/`):

```json
{
  "dsh": {
    "profile": {
      "bundles": ["…", "dsh-skill-manager"]
    }
  },
  "dependencies": {
    "dsh-skill-manager": "github:ThisIsLamer/dsh-skills-plugin"
  }
}
```

then, inside the profile directory:

```sh
pnpm install --no-frozen-lockfile
```

and refresh the page. The bundle inserts its `skill-manager` row through its
own `cordis.patch.yml`; no extra profile patch rows are needed.

> The package is named `dsh-skill-manager` — that is the name it resolves and
> appears under in the plugin inventory; the `dsh-skills-plugin` repository is
> its home.

## Adding a new skill

Skills are plain folders on disk; the plugin only controls their visibility.
Installation is conveniently delegated to the agent right in the chat — it
does everything itself:

> **add the leanrea skill**

or with the link straight away:

> **add this skill: https://github.com/aicodeking/leanrea**

Given such a request the agent:

1. finds the repository by name (GitHub search) or takes the given link;
2. checks the format: a skill is a directory bundle `<name>/SKILL.md` (or a
   flat `<name>.md`) with YAML frontmatter where `name` (kebab-case) and
   `description` are required;
3. copies the bundle into `$DSH_HOME/skills/<name>/` — the user root is
   visible in every workspace (writing outside the workspace needs Full
   access — confirm it if the harness asks);
4. optionally translates the `description` (and sometimes the body) — just
   ask for it in the same message;
5. the skill immediately appears in the model catalog (the watcher picks it
   up with no restart) and on the **Skills** page.

Example repositories that install this way without a single edit:

| Skill | Repository |
|---|---|
| [hallmark](https://github.com/Nutlope/hallmark) | websites that look designed, not generated |
| [impeccable](https://github.com/pbakaus/impeccable) | frontend craft, UX review, design systems |
| [leanrea](https://github.com/aicodeking/leanrea) | reverse engineering of binaries and bundles |

The SKILL.md format for your own skills:

```markdown
---
name: my-skill
description: What the skill does and when to use it (shown to the model in the catalog).
---

# Instructions

The full text the model receives when the skill is loaded…
```

Optional frontmatter keys: `whenToUse`, `metadata`,
`disable-model-invocation` (manual `/name` invocation only),
`user-invocable: false` (model only).

## Configuration

| Field | Default | Meaning |
|---|---|---|
| `skillsDir` | `$DSH_HOME/skills` | Absolute path of the managed skill root |
| `language` | `auto` | The page's own language: `auto` (follow the harness UI locale) or `en` / `ru` / `zh` |

The harness UI itself ships English and Chinese only; `language` makes this
plugin's page and popup render in another language (Russian, for example)
regardless of the UI locale.

Set fields in the `config` of the `skill-manager` row in the profile patch.

## API routes (host, authenticated Connection Fetch)

- `GET /api/skill-manager/state` — `{ dir, disabledDir, workspaces, skills }`
- `POST /api/skill-manager/read` `{ name }` — `{ name, description, body }`
- `POST /api/skill-manager/toggle` `{ name, enabled }`
- `POST /api/skill-manager/workspace-toggle` `{ name, workspace, off }`

## Development

```sh
git clone https://github.com/ThisIsLamer/dsh-skills-plugin.git
cd dsh-skills-plugin
node test/load.mjs   # load test in a real Cordis Context + route round-trip
node test/smoke.mjs  # both halves: routes/errors/conflicts; rendering and toggles
```

Local installation for debugging: **Plugins → Add plugin** → the path to the
checkout directory.

## License

MIT — see [LICENSE](LICENSE).
