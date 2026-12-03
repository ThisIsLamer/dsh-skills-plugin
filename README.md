# dsh-skills-plugin

**Skills page for the DeepSeek Harness Web GUI** — кнопка **Skills** в сайдбаре
(сразу под **Tasks**): список установленных скилов, вкл/выкл каждого, попап с
подробным описанием и управлением доступностью по воркспейсам.

*A Skills page for the DeepSeek Harness Web GUI: a **Skills** sidebar button
(right under **Tasks**) listing installed agent skills, with a global on/off
switch per skill, a details popup, and per-workspace availability control.*

![Skills page](docs/screenshot-skills.png)

## Возможности

- **Список скилов** из пользовательского корня (`$DSH_HOME/skills`) — имя,
  описание, тип (папка/файл), версия, лицензия, число файлов, размер.
- **Глобальное вкл/выкл** — выключение переносит бандл скила в
  `<корень>/.disabled/`, где одноуровневый discovery харнесса его больше не
  видит: скил мгновенно исчезает из каталога модели и из меню `/`, без
  перезапуска. Включение возвращает обратно.
- **Попап с подробным описанием** — клик по скилу открывает метаданные, полное
  описание и отрендеренные инструкции из SKILL.md (заголовки, списки, таблицы,
  блоки кода — собственный рендер без внешних зависимостей).
- **Вкл/выкл по воркспейсам** — выключение пишет маркер-бандл в
  `<воркспейс>/.dsh/skills/<имя>/`, который побеждает пользовательский корень
  по приоритету, и скил скрывается **только внутри этого воркспейса**; в
  остальных остаётся. Локальный скил воркспейса с тем же именем не трогается
  (показывается бейдж «local copy»).

![Details popup](docs/screenshot-popup.png)

Плагин не имеет рантайм-зависимостей: ставится прямо из git-чекаута, без
обращений к npm-registry. Все изменения подхватываются вотчером скил-провайдера
живьём — каталоги агентов обновляются на следующем шаге сессии.

## Установка

### Через веб-интерфейс

1. Откройте **Plugins** в левом сайдбаре.
2. **Add plugin** → введите `ThisIsLamer/dsh-skills-plugin`
   (или полный адрес `https://github.com/ThisIsLamer/dsh-skills-plugin`).
3. Дождитесь окончания установки → **Enable now**.
4. Обновите страницу (F5) — в сайдбаре под **Tasks** появится **Skills**.

### Вручную через профиль

В `package.json` вашего профиля (например `$DSH_HOME/profiles/web/`):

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

затем в директории профиля:

```sh
pnpm install --no-frozen-lockfile
```

и обновите страницу. Бандл подключает строку `skill-manager` через собственный
`cordis.patch.yml`, отдельных строк в патч профиля добавлять не нужно.

> Пакет называется `dsh-skill-manager` — это имя, под которым он резолвится и
> показывается в инвентаре плагинов; репозиторий `dsh-skills-plugin` — его дом.

## Как добавить новый скилл

Скилы — это обычные папки на диске, плагин только управляет их видимостью.
Установку удобно поручить агенту прямо в чат — он всё сделает сам:

> **добавь скилл leanrea**

или сразу со ссылкой:

> **добавь этот скилл: https://github.com/aicodeking/leanrea**

Агент по такой просьбе:

1. находит репозиторий по имени (поиск по GitHub) или берёт данную ссылку;
2. проверяет формат: скил — это директория-бандл `<имя>/SKILL.md` (или плоский
   `<имя>.md`) с YAML-frontmatter, где обязательны `name` (kebab-case) и
   `description`;
3. копирует бандл в `$DSH_HOME/skills/<имя>/` — пользовательский корень виден
   во всех воркспейсах (для записи вне воркспейса агенту нужен Full access —
   подтвердите его, если харнесс спросит);
4. по желанию переводит `description` (а иногда и тело) на русский — попросите
   об этом в той же фразе;
5. скил сразу появляется в каталоге модели (вотчер подхватывает без
   перезапуска) и на странице **Skills**.

Примеры репозиториев, которые ставятся так без единой правки:

| Скил | Репозиторий |
|---|---|
| [hallmark](https://github.com/Nutlope/hallmark) | дизайн сайтов «руками, а не генератором» |
| [impeccable](https://github.com/pbakaus/impeccable) | frontend-крафт, UX-ревью, дизайн-системы |
| [leanrea](https://github.com/aicodeking/leanrea) | реверс-инжиниринг бинарников и бандлов |

Формат SKILL.md для собственных скилов:

```markdown
---
name: my-skill
description: Что делает скил и когда его применять (видно модели в каталоге).
---

# Инструкции

Полный текст, который модель получает при загрузке скила…
```

Опциональные ключи frontmatter: `whenToUse`, `metadata`,
`disable-model-invocation` (только для ручного вызова `/имя`),
`user-invocable: false` (только для модели).

## Конфигурация

| Поле | По умолчанию | Значение |
|---|---|---|
| `skillsDir` | `$DSH_HOME/skills` | Абсолютный путь управляемого корня |

Задаётся в `config` строки `skill-manager` в патче профиля.

## Маршруты (host, authenticated Connection Fetch)

- `GET /api/skill-manager/state` — `{ dir, disabledDir, workspaces, skills }`
- `POST /api/skill-manager/read` `{ name }` — `{ name, description, body }`
- `POST /api/skill-manager/toggle` `{ name, enabled }`
- `POST /api/skill-manager/workspace-toggle` `{ name, workspace, off }`

## Разработка

```sh
git clone git@github.com:ThisIsLamer/dsh-skills-plugin.git
cd dsh-skills-plugin
node test/load.mjs   # загрузка в настоящем Cordis Context + round-trip роутов
node test/smoke.mjs  # оба тайфа: маршруты/ошибки/конфликты; рендер и тумблеры
```

Локальная установка для отладки: **Plugins → Add plugin** → путь к
директории чекаута.

## License

MIT — см. [LICENSE](LICENSE).
