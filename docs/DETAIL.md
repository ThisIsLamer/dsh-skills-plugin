# Skill Manager (Менеджер скилов)

**Skills** page in the Web sidebar (right under **Tasks**) for the DeepSeek
Harness: the list of skills installed in the user skill root
(`$DSH_HOME/skills`), with an on/off switch per skill, a details popup, and
per-workspace availability control.

Страница **«Скилы»** в веб-сайдбаре (сразу под **Tasks**): список скилов из
пользовательского корня (`$DSH_HOME/skills`), переключатель вкл/выкл для
каждого, попап с подробным описанием и управлением доступностью по
воркспейсам.

## Features / Возможности

- **Global toggle** — off moves the skill bundle into `<root>/.disabled/`,
  where the harness's one-level discovery no longer sees it; the agent
  catalog and the `/` menu drop it immediately, no restart needed.
- **Details popup** — click a skill for its metadata (version, license,
  files, size), the full description, and the rendered SKILL.md
  instructions.
- **Per-workspace toggle** — off writes a marker bundle into
  `<workspace>/.dsh/skills/`, which outranks the user root, so the skill is
  hidden inside that workspace only. A workspace's own local skill with the
  same name is never touched.

- **Глобальное вкл/выкл** — выключение переносит бандл скила в
  `<корень>/.disabled/`, где одноуровневый discovery его больше не видит;
  каталог агента и меню `/` обновляются сразу, без перезапуска.
- **Попап с описанием** — клик по скилу открывает метаданные (версия,
  лицензия, файлы, размер), полное описание и отрендеренные инструкции
  SKILL.md.
- **Вкл/выкл по воркспейсам** — выключение пишет маркер-бандл в
  `<воркспейс>/.dsh/skills/`, который побеждает пользовательский корень, и
  скил скрывается только внутри этого воркспейса. Локальный скил воркспейса
  с тем же именем не трогается.

## Configuration / Конфигурация

| Field | Default | Meaning |
|---|---|---|
| `skillsDir` | `$DSH_HOME/skills` | Absolute path of the managed skill root |
| `language` | `auto` | The page's own language: `auto` (follow the harness UI locale) or `en` / `ru` / `zh` |

| Поле | По умолчанию | Значение |
|---|---|---|
| `skillsDir` | `$DSH_HOME/skills` | Абсолютный путь управляемого корня |
| `language` | `auto` | Язык страницы: `auto` (язык UI харнесса) или `en` / `ru` / `zh` |

The harness UI itself ships English and Chinese only; `language` makes this
plugin's page and popup render in another language regardless of the UI
locale.

UI харнесса сам знает только английский и китайский; `language` позволяет
странице и попапу этого плагина рендериться на другом языке независимо от
языка UI.

No runtime dependencies; installs from a plain git checkout.
Без рантайм-зависимостей; ставится прямо из git-чекаута.
