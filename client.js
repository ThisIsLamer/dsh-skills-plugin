/**
 * Browser half of dsh-skill-manager.
 *
 * Contributes the "Skills" sidebar panel (right under "Tasks") and one main
 * page: the list of skills installed in the managed DSH user skill root,
 * each with an on/off switch. Switching moves the skill's bundle between the
 * root and the root's `.disabled` area through the Host half's authenticated
 * JSON routes under `api/skill-manager/`; the skill provider's own watcher
 * then refreshes agent catalogs, so the change reaches sessions without any
 * restart.
 *
 * Clicking a skill opens a details popup: the full description, metadata
 * chips, the rendered SKILL.md instructions, and per-workspace availability —
 * a workspace switch shadows the skill inside that workspace only, using the
 * harness's project-root-over-user-root precedence.
 */
window.__ModuleLoader__.load({
  id: 'dsh-skill-manager',
  factory(require) {
    const React = require('react');
    const ui = require('@deepseek-ai/dsh-client-ui-primitives');
    const h = React.createElement;

    const NS = 'skill-manager';
    const ROUTE = 'api/skill-manager/';
    const PANEL_ID = 'skill-manager';

    // ---------------------------------------------------------------------
    // Dictionaries
    // ---------------------------------------------------------------------

    const en = {
      'panel': 'Skills',
      'head.title': 'Skills',
      'head.root': 'Folder: {path}',
      'head.refresh': 'Refresh',
      'head.counts': '{on} on · {off} off',
      'head.loading': 'Loading skills…',
      'row.bundle': 'folder',
      'row.file': 'file',
      'row.noDescription': 'No description.',
      'row.enable': 'Enable skill',
      'row.disable': 'Disable skill',
      'row.open': 'Open skill details',
      'empty.none': 'No skills in the managed folder yet.',
      'empty.hint': 'A skill is a <name>/SKILL.md folder or a <name>.md file in {path}. Disabled skills move to its .disabled subfolder and disappear from agent catalogs.',
      'dialog.close': 'Close',
      'dialog.loading': 'Loading the skill instructions…',
      'dialog.readError': 'Could not read the skill file.',
      'dialog.description': 'About',
      'dialog.instructions': 'Instructions',
      'dialog.workspaces': 'Per-workspace availability',
      'dialog.workspacesHint': 'Switching off hides the skill inside that workspace only; everywhere else keeps it.',
      'dialog.workspacesNone': 'No workspaces yet.',
      'dialog.local': 'local copy',
      'dialog.localHint': 'This workspace has its own skill with this name; manage it in its files.',
      'dialog.missing': 'folder not found',
      'dialog.globalLabel': 'Available everywhere (user level)',
      'dialog.globalOff': 'Disabled globally — turn it back on to manage workspaces.',
      'ws.enable': 'Enable in this workspace',
      'ws.disable': 'Disable in this workspace',
      'meta.version': 'v{v}',
      'meta.files': '{n} files',
      'error.unknown': 'Something went wrong.',
      'error.bad-request': 'The request was malformed.',
      'error.invalid': 'Invalid skill name.',
      'error.not-found': 'The skill is not in the expected place.',
      'error.no-workspace': 'The workspace folder does not exist.',
      'error.conflict': 'An entry with this name already exists on the other side.',
      'error.localConflict': 'That workspace holds its own skill with this name.',
      'error.io': 'The file operation failed.',
    };

    const ru = {
      'panel': 'Скилы',
      'head.title': 'Скилы',
      'head.root': 'Папка: {path}',
      'head.refresh': 'Обновить',
      'head.counts': '{on} вкл · {off} выкл',
      'head.loading': 'Загрузка скилов…',
      'row.bundle': 'папка',
      'row.file': 'файл',
      'row.noDescription': 'Без описания.',
      'row.enable': 'Включить скил',
      'row.disable': 'Выключить скил',
      'row.open': 'Открыть описание скила',
      'empty.none': 'В управляемой папке пока нет скилов.',
      'empty.hint': 'Скил — это папка <имя>/SKILL.md или файл <имя>.md в {path}. Выключенные скилы перемещаются в подпапку .disabled и исчезают из каталогов агентов.',
      'dialog.close': 'Закрыть',
      'dialog.loading': 'Загружаются инструкции скила…',
      'dialog.readError': 'Не удалось прочитать файл скила.',
      'dialog.description': 'Описание',
      'dialog.instructions': 'Инструкции',
      'dialog.workspaces': 'Доступность по воркспейсам',
      'dialog.workspacesHint': 'Выключение скрывает скил только внутри этого воркспейса; в остальных он остаётся.',
      'dialog.workspacesNone': 'Пока нет воркспейсов.',
      'dialog.local': 'локальная копия',
      'dialog.localHint': 'В этом воркспейсе есть свой скил с таким именем; управляйте им в его файлах.',
      'dialog.missing': 'папка не найдена',
      'dialog.globalLabel': 'Доступен везде (пользовательский уровень)',
      'dialog.globalOff': 'Выключен глобально — включите обратно, чтобы управлять воркспейсами.',
      'ws.enable': 'Включить в этом воркспейсе',
      'ws.disable': 'Выключить в этом воркспейсе',
      'meta.version': 'v{v}',
      'meta.files': '{n} файлов',
      'error.unknown': 'Что-то пошло не так.',
      'error.bad-request': 'Запрос повреждён.',
      'error.invalid': 'Неверное имя скила.',
      'error.not-found': 'Скил не найден в ожидаемом месте.',
      'error.no-workspace': 'Папка воркспейса не существует.',
      'error.conflict': 'На другой стороне уже есть запись с таким именем.',
      'error.localConflict': 'В этом воркспейсе есть свой скил с таким именем.',
      'error.io': 'Файловая операция не удалась.',
    };

    const zh = {
      'panel': '技能',
      'head.title': '技能',
      'head.root': '目录：{path}',
      'head.refresh': '刷新',
      'head.counts': '{on} 开 · {off} 关',
      'head.loading': '正在加载技能…',
      'row.bundle': '文件夹',
      'row.file': '文件',
      'row.noDescription': '暂无描述。',
      'row.enable': '启用技能',
      'row.disable': '停用技能',
      'row.open': '查看技能详情',
      'empty.none': '托管目录中还没有技能。',
      'empty.hint': '技能是 {path} 下的 <名称>/SKILL.md 文件夹或 <名称>.md 文件。停用的技能会移入 .disabled 子文件夹，并从代理目录中消失。',
      'dialog.close': '关闭',
      'dialog.loading': '正在加载技能说明…',
      'dialog.readError': '无法读取技能文件。',
      'dialog.description': '简介',
      'dialog.instructions': '说明',
      'dialog.workspaces': '按工作区的可用性',
      'dialog.workspacesHint': '关闭只会隐藏该工作区内的技能；其他工作区保持可用。',
      'dialog.workspacesNone': '还没有工作区。',
      'dialog.local': '本地副本',
      'dialog.localHint': '该工作区有自己的同名技能；请在它的文件中管理。',
      'dialog.missing': '文件夹不存在',
      'dialog.globalLabel': '全局可用（用户级）',
      'dialog.globalOff': '已全局停用——请先重新启用才能管理工作区。',
      'ws.enable': '在此工作区启用',
      'ws.disable': '在此工作区停用',
      'meta.version': 'v{v}',
      'meta.files': '{n} 个文件',
      'error.unknown': '出了点问题。',
      'error.bad-request': '请求格式错误。',
      'error.invalid': '技能名称无效。',
      'error.not-found': '技能不在预期位置。',
      'error.no-workspace': '工作区文件夹不存在。',
      'error.conflict': '另一侧已存在同名条目。',
      'error.localConflict': '该工作区有自己的同名技能。',
      'error.io': '文件操作失败。',
    };

    // ---------------------------------------------------------------------
    // Styles
    // ---------------------------------------------------------------------

    const CSS = `
.smp-page{width:100%;min-width:0;height:100%;min-height:0;color:var(--dsw-alias-label-primary);background:var(--dsw-alias-bg-base);font-size:14px;line-height:1.6;display:flex;flex-direction:column;overflow:hidden}
.smp-head{flex:none;display:flex;flex-wrap:wrap;align-items:center;gap:8px 16px;padding:20px clamp(16px,3vw,32px) 12px}
.smp-headText{min-width:0;display:flex;flex-direction:column;gap:2px}
.smp-headText h1{min-width:0;margin:0;font-size:20px;font-weight:500;line-height:28px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.smp-caption{min-width:0;max-width:480px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--dsw-alias-label-tertiary);font-size:12px;font-family:var(--ds-font-family-code,monospace)}
.smp-headActions{margin-left:auto;display:flex;flex-wrap:wrap;align-items:center;gap:10px}
.smp-counts{flex:none;color:var(--dsw-alias-label-tertiary);font-size:13px;font-variant-numeric:tabular-nums}
.smp-iconBtn{display:inline-flex;align-items:center;justify-content:center;width:28px;height:28px;border:0;border-radius:8px;background:transparent;color:var(--dsw-alias-label-tertiary);cursor:pointer}
.smp-iconBtn:hover{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}
.smp-iconBtn:focus-visible{outline:2px solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary));outline-offset:1px}
.smp-btn{display:inline-flex;align-items:center;gap:6px;height:30px;padding:0 14px;border-radius:15px;border:.5px solid transparent;font:inherit;font-size:13px;line-height:20px;color:var(--dsw-alias-label-primary);background:var(--dsw-alias-interactive-bg-hover);cursor:pointer;white-space:nowrap}
.smp-btn:hover{background:var(--dsw-alias-interactive-bg-active)}
.smp-btn:focus-visible{outline:2px solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary));outline-offset:1px}
.smp-body{flex:1;min-height:0;overflow-y:auto;padding:0 clamp(16px,3vw,32px) 20px;--dsh-scrollbar-width:9px}
.smp-list{max-width:860px;margin:0 auto;display:flex;flex-direction:column;gap:10px}
.smp-row{flex:none;display:flex;align-items:flex-start;gap:12px;border:.5px solid var(--dsw-alias-border-l4);border-radius:12px;background:var(--dsw-alias-bg-layer-1);padding:12px 14px;cursor:pointer;text-align:left;font:inherit;color:inherit;width:100%}
.smp-row:hover{border-color:var(--dsw-alias-border-l2)}
.smp-row:focus-visible{outline:2px solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary));outline-offset:1px}
.smp-rowOff{opacity:.62}
.smp-rowIcon{flex:none;color:var(--dsw-alias-state-business-primary);display:inline-flex;justify-content:center;align-items:center;padding-top:2px}
.smp-rowOff .smp-rowIcon{color:var(--dsw-alias-label-caption)}
.smp-rowMain{flex:1;min-width:0;display:flex;flex-direction:column;gap:3px}
.smp-rowNameLine{display:flex;flex-wrap:wrap;align-items:baseline;gap:8px;min-width:0}
.smp-rowName{font-size:14px;font-weight:500;font-family:var(--ds-font-family-code,monospace);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.smp-rowKind{flex:none;color:var(--dsw-alias-label-caption);font-size:11px;background:var(--dsw-alias-bg-base);border-radius:6px;padding:0 6px;border:.5px solid var(--dsw-alias-border-l4)}
.smp-rowDesc{color:var(--dsw-alias-label-secondary);font-size:13px;line-height:1.5;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.smp-rowSwitch{flex:none;align-self:center}
.smp-error{flex:none;margin:0 clamp(16px,3vw,32px) 12px;padding:10px 14px;border-radius:10px;background:var(--dsw-alias-state-error-bg,rgba(224,83,61,.12));color:var(--dsw-alias-state-error-primary);font-size:13px}
.smp-empty{max-width:560px;margin:48px auto;text-align:center;display:flex;flex-direction:column;gap:8px;color:var(--dsw-alias-label-secondary)}
.smp-emptyTitle{font-size:15px;font-weight:500;color:var(--dsw-alias-label-primary)}
.smp-emptyHint{font-size:13px;line-height:1.6;color:var(--dsw-alias-label-tertiary)}
.smp-emptyHint code{font-family:var(--ds-font-family-code,monospace);font-size:12px}
.smp-overlay{position:fixed;inset:0;z-index:60;background:rgba(0,0,0,.4);display:flex;align-items:center;justify-content:center;padding:24px}
.smp-dialog{width:min(720px,100%);max-height:min(82vh,760px);display:flex;flex-direction:column;border-radius:16px;border:.5px solid var(--dsw-alias-border-l3);background:var(--dsw-alias-bg-base);box-shadow:0 24px 64px rgba(0,0,0,.28);overflow:hidden}
.smp-dialogHead{flex:none;display:flex;align-items:center;gap:10px;padding:16px 20px 12px;border-bottom:.5px solid var(--dsw-alias-border-l4)}
.smp-dialogTitle{min-width:0;flex:1;font-size:17px;font-weight:500;font-family:var(--ds-font-family-code,monospace);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.smp-dialogBody{flex:1;min-height:0;overflow-y:auto;padding:16px 20px;display:flex;flex-direction:column;gap:16px;--dsh-scrollbar-width:9px}
.smp-dialogFoot{flex:none;display:flex;align-items:center;gap:12px;padding:12px 20px;border-top:.5px solid var(--dsw-alias-border-l4)}
.smp-dialogFootLabel{flex:1;min-width:0;color:var(--dsw-alias-label-secondary);font-size:13px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.smp-chips{display:flex;flex-wrap:wrap;gap:6px}
.smp-chip{flex:none;color:var(--dsw-alias-label-tertiary);font-size:11px;background:var(--dsw-alias-bg-layer-1);border-radius:6px;padding:1px 7px;border:.5px solid var(--dsw-alias-border-l4)}
.smp-chipWarn{color:var(--dsw-alias-state-error-primary)}
.smp-sectionTitle{font-size:13px;font-weight:500;color:var(--dsw-alias-label-secondary);margin:0 0 2px}
.smp-sectionHint{font-size:12px;color:var(--dsw-alias-label-tertiary);line-height:1.5;margin:0 0 8px}
.smp-dialogDesc{font-size:14px;line-height:1.65;color:var(--dsw-alias-label-primary)}
.smp-wsList{display:flex;flex-direction:column;gap:2px;border:.5px solid var(--dsw-alias-border-l4);border-radius:12px;background:var(--dsw-alias-bg-layer-1);padding:6px}
.smp-wsRow{display:flex;align-items:center;gap:10px;padding:7px 10px;border-radius:8px;min-height:36px}
.smp-wsRow:hover{background:var(--dsw-alias-interactive-bg-hover)}
.smp-wsMain{flex:1;min-width:0;display:flex;flex-direction:column;gap:1px}
.smp-wsTitle{font-size:13px;font-weight:500;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.smp-wsPath{font-size:11px;color:var(--dsw-alias-label-tertiary);font-family:var(--ds-font-family-code,monospace);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.smp-wsBadge{flex:none;color:var(--dsw-alias-label-caption);font-size:11px;background:var(--dsw-alias-bg-base);border-radius:6px;padding:0 6px;border:.5px solid var(--dsw-alias-border-l4)}
.smp-wsRowMissing{opacity:.55}
.smp-md{font-size:14px;line-height:1.65;color:var(--dsw-alias-label-primary);overflow-wrap:anywhere}
.smp-md :is(h1,h2,h3,h4){line-height:1.35;margin:14px 0 6px}
.smp-md :is(h1,h2){font-size:16px;font-weight:600}
.smp-md :is(h3,h4){font-size:14px;font-weight:600}
.smp-md p{margin:6px 0}
.smp-md :is(ul,ol){margin:6px 0;padding-left:22px}
.smp-md li{margin:2px 0}
.smp-md :is(pre,code){font-family:var(--ds-font-family-code,monospace);font-size:12.5px}
.smp-md pre{background:var(--dsw-alias-bg-layer-1);border-radius:10px;padding:10px 12px;overflow-x:auto;margin:8px 0}
.smp-md code{background:var(--dsw-alias-bg-layer-1);border-radius:4px;padding:0 4px}
.smp-md pre code{background:transparent;padding:0}
.smp-md :is(a,a:visited){color:var(--dsw-alias-state-business-primary)}
.smp-md blockquote{margin:8px 0;padding:2px 12px;border-left:3px solid var(--dsw-alias-border-l3);color:var(--dsw-alias-label-secondary)}
.smp-md hr{border:0;border-top:.5px solid var(--dsw-alias-border-l4);margin:12px 0}
.smp-md table{border-collapse:collapse;margin:8px 0;font-size:13px}
.smp-md :is(th,td){border:.5px solid var(--dsw-alias-border-l4);padding:4px 8px;text-align:left}
.smp-md tr:nth-child(2n){background:var(--dsw-alias-bg-layer-1)}
.smp-mdBox{margin-right:6px}
`;

    // ---------------------------------------------------------------------
    // Helpers
    // ---------------------------------------------------------------------

    /** `1234567` → `1.2 MB`; keeps tiny values readable. */
    function sizeText(bytes) {
      if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
      if (bytes < 1024) return `${bytes} B`;
      if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 102.4) / 10)} KB`;
      return `${Math.round(bytes / (102.4 * 1024)) / 10} MB`;
    }

    // ---------------------------------------------------------------------
    // A small total markdown renderer (never throws, whatever the input).
    // Replaces the shared MarkdownText primitive, whose internal contract
    // (labels, delegates) is not part of this plugin's control.
    // ---------------------------------------------------------------------

    /** Inline marks of one text run: `code`, **bold**, *italic*, [text](url). */
    function inlineMarkdown(text, keyBase) {
      const out = [];
      let rest = String(text);
      let key = 0;
      const nextKey = () => `${keyBase}-${key++}`;
      while (rest !== '') {
        let match;
        if ((match = /^`([^`]+)`/.exec(rest)) !== null) {
          out.push(h('code', { key: nextKey() }, match[1]));
        } else if ((match = /^\*\*([\s\S]+?)\*\*/.exec(rest)) !== null) {
          out.push(h('strong', { key: nextKey() }, ...inlineMarkdown(match[1], nextKey())));
        } else if ((match = /^\[([^\]]*)\]\(([^)\s]+)\)/.exec(rest)) !== null) {
          out.push(h('a', { key: nextKey(), href: match[2], target: '_blank', rel: 'noreferrer' }, match[1]));
        } else if ((match = /^\*([^*\n]+)\*/.exec(rest)) !== null) {
          out.push(h('em', { key: nextKey() }, ...inlineMarkdown(match[1], nextKey())));
        } else {
          // Take plain text up to the next potential mark start.
          const at = (() => {
            const candidates = ['`', '**', '[', '*'].map((mark) => rest.indexOf(mark)).filter((index) => index > 0);
            return candidates.length > 0 ? Math.min(...candidates) : -1;
          })();
          if (at === -1) { out.push(rest); break; }
          out.push(rest.slice(0, at));
          rest = rest.slice(at);
          continue;
        }
        rest = rest.slice(match[0].length);
      }
      return out;
    }

    /** Split one markdown body into block elements. */
    function renderMarkdown(text) {
      const lines = String(text).replace(/\r\n?/g, '\n').split('\n');
      const blocks = [];
      let index = 0;
      let key = 0;
      const nextKey = () => `md-${key++}`;
      while (index < lines.length) {
        const line = lines[index];
        if (line.trim() === '') { index += 1; continue; }

        // Fenced code block.
        const fence = /^\s*(`{3,}|~{3,})/.exec(line);
        if (fence !== null) {
          const body = [line.slice(fence[0].length)];
          index += 1;
          while (index < lines.length && !/^\s*(`{3,}|~{3,})/.test(lines[index])) {
            body.push(lines[index]);
            index += 1;
          }
          index += 1; // closing fence, or end of input
          blocks.push(h('pre', { key: nextKey() }, h('code', null, body.join('\n'))));
          continue;
        }

        // Heading.
        const heading = /^(#{1,6})\s+(.*)$/.exec(line);
        if (heading !== null) {
          const level = Math.min(heading[1].length + 1, 6); // h1 in a popup is too loud
          blocks.push(h(`h${level}`, { key: nextKey() }, ...inlineMarkdown(heading[2].trim(), nextKey())));
          index += 1;
          continue;
        }

        // Horizontal rule.
        if (/^\s*(-{3,}|\*{3,}|_{3,})\s*$/.test(line)) {
          blocks.push(h('hr', { key: nextKey() }));
          index += 1;
          continue;
        }

        // Blockquote.
        if (/^\s*>/.test(line)) {
          const quoted = [];
          while (index < lines.length && /^\s*>/.test(lines[index])) {
            quoted.push(lines[index].replace(/^\s*>\s?/, ''));
            index += 1;
          }
          blocks.push(h('blockquote', { key: nextKey() }, ...inlineMarkdown(quoted.join(' '), nextKey())));
          continue;
        }

        // Table: a header row followed by a delimiter row.
        if (/^\s*\|/.test(line) && index + 1 < lines.length && /^\s*\|?[\s:|-]*-[\s:|-]*\|?\s*$/.test(lines[index + 1])) {
          const rows = [];
          while (index < lines.length && /^\s*\|/.test(lines[index])) {
            rows.push(lines[index]);
            index += 1;
          }
          // Markdown tables escape in-cell pipes as `\|`; split on real
          // separators only, then unescape the pipe back for display.
          const cells = (row) => row.trim().replace(/^\|/, '').replace(/\|$/, '').split(/(?<!\\)\|/).map((cell) => cell.trim().replace(/\\\|/g, '|'));
          const header = cells(rows[0]);
          const bodyRows = rows.slice(2).map(cells);
          blocks.push(h('table', { key: nextKey() },
            h('thead', { key: 'h' }, h('tr', null, header.map((cell, i) => h('th', { key: i }, ...inlineMarkdown(cell, `th${i}`))))),
            h('tbody', { key: 'b' }, bodyRows.map((row, r) => h('tr', { key: r }, row.map((cell, i) => h('td', { key: i }, ...inlineMarkdown(cell, `td${r}-${i}`))))))));
          continue;
        }

        // List (with nesting by indent).
        if (/^\s*([-*+]|\d+\.)\s+/.test(line)) {
          const [element, next] = parseList(lines, index, nextKey);
          blocks.push(element);
          index = next;
          continue;
        }

        // Paragraph: consecutive plain lines.
        const paragraph = [];
        while (index < lines.length && lines[index].trim() !== '' && !/^\s*(`{3,}|~{3,}|#{1,6}\s|>|[-*+]\s|\d+\.\s|\|)/.test(lines[index]) && !/^\s*(-{3,}|\*{3,}|_{3,})\s*$/.test(lines[index])) {
          paragraph.push(lines[index].trim());
          index += 1;
        }
        if (paragraph.length === 0) { index += 1; continue; } // an unrecognized line is skipped, never crashes
        blocks.push(h('p', { key: nextKey() }, ...inlineMarkdown(paragraph.join(' '), nextKey())));
      }
      return blocks;
    }

    /** One list (bulleted or numbered) starting at `start`, with nested items. */
    function parseList(lines, start, keyBase) {
      const root = /^\s*([-*+]|\d+\.)\s+/.exec(lines[start]);
      const rootIndent = lines[start].length - lines[start].trimStart().length;
      const ordered = /\d+\./.test(root[1]);
      const items = [];
      let index = start;
      let key = 0;
      while (index < lines.length) {
        const line = lines[index];
        if (line.trim() === '') {
          // A blank line ends the list unless the next line continues it.
          const next = lines[index + 1] ?? '';
          if (!/^\s*([-*+]|\d+\.)\s+/.test(next)) break;
          index += 1;
          continue;
        }
        const item = /^(\s*)([-*+]|\d+\.)\s+(.*)$/.exec(line);
        if (item === null) break;
        const indent = item[1].length;
        if (indent < rootIndent) break;
        if (indent > rootIndent + 1) {
          // Deeper line: belongs to the previous item as a nested list (or text).
          const previous = items[items.length - 1];
          if (previous !== undefined) {
            const [nested, next] = parseList(lines, index, `${keyBase}-n${key}`);
            previous.children.push(nested);
            index = next;
            key += 1;
            continue;
          }
          index += 1;
          continue;
        }
        const text = item[3];
        const checkbox = /^\[([ xX])\]\s*(.*)$/.exec(text);
        items.push({
          key: `${keyBase}-i${key++}`,
          text: checkbox !== null ? checkbox[2] : text,
          checkbox: checkbox === null ? undefined : checkbox[1] !== ' ',
          children: [],
        });
        index += 1;
      }
      const element = h(ordered ? 'ol' : 'ul', { key: keyBase }, items.map((item) => h('li', { key: item.key },
        item.checkbox === undefined ? null : h('span', { key: 'box', className: 'smp-mdBox' }, item.checkbox ? '☑' : '☐'),
        h('span', { key: 'text' }, ...inlineMarkdown(item.text, `${item.key}-t`)),
        item.children.length > 0 ? item.children[0] : null)));
      return [element, index];
    }

    // ---------------------------------------------------------------------
    // Application
    // ---------------------------------------------------------------------

    function apply(ctx) {
      ctx.effect(() => ctx.locale.register(NS, { en, ru, zh }), 'skill-manager: dictionaries');
      const tAuto = ctx.locale.bind(NS);

      // The harness UI itself ships English and Chinese only. The host row's
      // `language` option ('auto' | 'en' | 'ru' | 'zh') lets this plugin's
      // page and popup render in another language regardless of the UI
      // locale; 'auto' follows the UI locale with an English fallback.
      let language = 'auto';
      const dictionaries = { en, ru, zh };
      const interpolate = (text, params) => {
        if (params === undefined) return text;
        let out = text;
        for (const [name, value] of Object.entries(params)) out = out.replaceAll(`{${name}}`, String(value));
        return out;
      };
      const t = (key, params) => {
        if (language === 'auto') return tAuto(key, params);
        const dict = dictionaries[language] ?? dictionaries.en;
        return interpolate(dict[key] ?? dictionaries.en[key] ?? key, params);
      };
      const setLanguage = (value) => {
        language = typeof value === 'string' && value in dictionaries ? value : 'auto';
      };

      const style = document.createElement('style');
      style.textContent = CSS;
      document.head.append(style);
      ctx.effect(() => () => style.remove(), 'skill-manager: styles');

      const routeUrl = (endpoint) => new URL(ROUTE + endpoint, document.baseURI).href;

      /** Call one Host route; a non-2xx answer throws its localized reason. */
      async function request(endpoint, body) {
        const init = body === undefined
          ? { method: 'GET', credentials: 'same-origin' }
          : { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) };
        const response = await fetch(routeUrl(endpoint), init);
        if (!response.ok) {
          const payload = await response.json().catch(() => undefined);
          const key = `error.${payload?.error}`;
          const text = payload?.error === undefined ? key : t(key);
          throw Object.assign(new Error(text !== key ? text : payload?.message || t('error.unknown')), { code: payload?.error });
        }
        return response.json();
      }

      const api = {
        load: () => request('state'),
        read: (name) => request('read', { name }),
        toggle: (name, enabled) => request('toggle', { name, enabled }),
        workspaceToggle: (name, workspace, off) => request('workspace-toggle', { name, workspace, off }),
      };

      /** The main page: the managed skill list with one switch per skill. */
      function SkillsPage({ api, t, setLanguage }) {
        const [state, setState] = React.useState(null);
        const [error, setError] = React.useState(null);
        const [busy, setBusy] = React.useState(null);
        const [dialogName, setDialogName] = React.useState(null);

        const load = React.useCallback(async () => {
          try {
            setError(null);
            const next = await api.load();
            setLanguage?.(next?.language);
            setState(next);
          } catch (e) {
            setError(e);
          }
        }, [api, setLanguage]);

        React.useEffect(() => { load(); }, [load]);

        const toggle = async (name, enabled) => {
          setBusy(name);
          try {
            await api.toggle(name, enabled);
            await load();
          } catch (e) {
            setError(e);
          } finally {
            setBusy(null);
          }
        };

        const skills = state?.skills ?? [];
        const on = skills.filter((skill) => skill.enabled).length;
        const off = skills.length - on;
        const openDialog = (skill) => setDialogName(skill.name);
        // The dialog always reads the live record from the current state, so
        // a close-and-reopen shows the latest toggles without a page reload.
        const dialogSkill = state === null || dialogName === null
          ? undefined
          : state.skills.find((skill) => skill.name === dialogName);

        return h('div', { className: 'smp-page' },
          h('div', { className: 'smp-head' },
            h('div', { className: 'smp-headText' },
              h('h1', null, t('head.title')),
              state ? h('div', { className: 'smp-caption', title: state.dir }, t('head.root', { path: state.dir })) : null),
            h('div', { className: 'smp-headActions' },
              state !== null && skills.length > 0
                ? h('span', { className: 'smp-counts' }, t('head.counts', { on, off }))
                : null,
              h('button', { className: 'smp-iconBtn', onClick: load, title: t('head.refresh'), 'aria-label': t('head.refresh') },
                h(ui.IconRefreshOutlineRegular, { size: 16 })))),
          error ? h('div', { className: 'smp-error', role: 'alert' }, error.message ?? String(error)) : null,
          state === null && error === null
            ? h('div', { className: 'smp-empty' }, h('div', { className: 'smp-emptyHint' }, t('head.loading')))
            : state !== null && skills.length === 0
              ? h('div', { className: 'smp-body' },
                  h('div', { className: 'smp-empty' },
                    h('div', { className: 'smp-emptyTitle' }, t('empty.none')),
                    h('div', { className: 'smp-emptyHint' }, t('empty.hint', { path: state.dir }))))
              : h('div', { className: 'smp-body' },
                  h('div', { className: 'smp-list' },
                    skills.map((skill) => h(SkillRow, {
                      key: skill.name,
                      skill,
                      busy: busy === skill.name,
                      onToggle: toggle,
                      onOpen: openDialog,
                      t,
                    })))),
          dialogSkill !== undefined
            ? h(SkillDialog, {
                key: dialogSkill.name,
                skill: dialogSkill,
                workspaces: state.workspaces,
                api,
                t,
                onClose: () => setDialogName(null),
                onChanged: load,
                onGlobalToggle: async (name, enabled) => { setDialogName(null); await toggle(name, enabled); },
              })
            : null);
      }

      /** One skill card: icon, name, kind, description, and the switch. */
      function SkillRow({ skill, busy, onToggle, onOpen, t }) {
        return h('div', {
          className: `smp-row${skill.enabled ? '' : ' smp-rowOff'}`,
          role: 'button',
          tabIndex: 0,
          onClick: () => onOpen(skill),
          onKeyDown: (event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); onOpen(skill); } },
          'aria-label': t('row.open'),
        },
          h('div', { className: 'smp-rowIcon' }, h(ui.IconSparkleRegular, { size: 18 })),
          h('div', { className: 'smp-rowMain' },
            h('div', { className: 'smp-rowNameLine' },
              h('span', { className: 'smp-rowName', title: skill.name }, skill.name),
              h('span', { className: 'smp-rowKind' }, t(skill.kind === 'bundle' ? 'row.bundle' : 'row.file'))),
            h('div', { className: 'smp-rowDesc', title: skill.description }, skill.description || t('row.noDescription'))),
          h('div', {
            className: 'smp-rowSwitch',
            onClick: (event) => event.stopPropagation(),
            onKeyDown: (event) => event.stopPropagation(),
          },
            h(ui.Switch, {
              checked: skill.enabled,
              onChange: (value) => onToggle(skill.name, value),
              label: t(skill.enabled ? 'row.disable' : 'row.enable'),
              disabled: busy,
            })));
      }

      /** The details popup for one skill. */
      function SkillDialog({ skill, workspaces, api, t, onClose, onChanged, onGlobalToggle }) {
        const [detail, setDetail] = React.useState(null);
        const [readError, setReadError] = React.useState(null);
        const [offIn, setOffIn] = React.useState(() => new Set(skill.offIn ?? []));
        const [busy, setBusy] = React.useState(null);
        const [error, setError] = React.useState(null);

        React.useEffect(() => {
          let cancelled = false;
          api.read(skill.name)
            .then((payload) => { if (!cancelled) setDetail(payload); })
            .catch((e) => { if (!cancelled) setReadError(e); });
          return () => { cancelled = true; };
        }, [api, skill.name]);

        React.useEffect(() => {
          const onKey = (event) => { if (event.key === 'Escape') onClose(); };
          window.addEventListener('keydown', onKey);
          return () => window.removeEventListener('keydown', onKey);
        }, [onClose]);

        const toggleWorkspace = async (path, turnOff) => {
          setBusy(path);
          setError(null);
          try {
            await api.workspaceToggle(skill.name, path, turnOff);
            setOffIn((previous) => {
              const next = new Set(previous);
              if (turnOff) next.add(path); else next.delete(path);
              return next;
            });
            // Refresh the page state so the next open (and the list behind
            // the overlay) sees the persisted override without a reload.
            onChanged?.();
          } catch (e) {
            setError(e);
          } finally {
            setBusy(null);
          }
        };

        const chips = [
          t(skill.kind === 'bundle' ? 'row.bundle' : 'row.file'),
          skill.version !== undefined && skill.version !== '' ? t('meta.version', { v: skill.version }) : null,
          skill.license !== undefined && skill.license !== '' ? skill.license : null,
          skill.files !== undefined ? t('meta.files', { n: skill.files }) : null,
          skill.bytes !== undefined ? sizeText(skill.bytes) : null,
        ].filter((chip) => chip !== null);

        return h('div', {
          className: 'smp-overlay',
          onPointerDown: (event) => { if (event.target === event.currentTarget) onClose(); },
        },
          h('div', { className: 'smp-dialog', role: 'dialog', 'aria-modal': 'true', 'aria-label': skill.name },
            h('div', { className: 'smp-dialogHead' },
              h('div', { className: 'smp-rowIcon' }, h(ui.IconSparkleRegular, { size: 18 })),
              h('div', { className: 'smp-dialogTitle', title: skill.name }, skill.name),
              h('button', { className: 'smp-iconBtn', onClick: onClose, 'aria-label': t('dialog.close'), title: t('dialog.close') },
                h(ui.IconCloseOutlineRegular, { size: 16 }))),
            h('div', { className: 'smp-dialogBody' },
              h('div', { className: 'smp-chips' },
                chips.map((chip, index) => h('span', { key: index, className: 'smp-chip' }, chip))),
              h('div', null,
                h('h3', { className: 'smp-sectionTitle' }, t('dialog.description')),
                h('div', { className: 'smp-dialogDesc' }, detail?.description || skill.description || t('row.noDescription'))),
              skill.enabled && workspaces.length > 0
                ? h('div', null,
                    h('h3', { className: 'smp-sectionTitle' }, t('dialog.workspaces')),
                    h('p', { className: 'smp-sectionHint' }, t('dialog.workspacesHint')),
                    h('div', { className: 'smp-wsList' },
                      workspaces.map((workspace) => h(WorkspaceRow, {
                        key: workspace.path,
                        workspace,
                        local: (skill.localIn ?? []).includes(workspace.path),
                        off: offIn.has(workspace.path),
                        busy: busy === workspace.path,
                        onToggle: toggleWorkspace,
                        t,
                      }))))
                : skill.enabled
                  ? h('p', { className: 'smp-sectionHint' }, t('dialog.workspacesNone'))
                  : h('p', { className: 'smp-sectionHint' }, t('dialog.globalOff')),
              h('div', null,
                h('h3', { className: 'smp-sectionTitle' }, t('dialog.instructions')),
                readError !== null
                  ? h('div', { className: 'smp-error', role: 'alert' }, readError.message ?? t('dialog.readError'))
                  : detail === null
                    ? h('div', { className: 'smp-emptyHint' }, t('dialog.loading'))
                    : h('div', { className: 'smp-md', 'data-skill-body': true },
                        ...renderMarkdown(detail.body))),
              error ? h('div', { className: 'smp-error', role: 'alert' }, error.message ?? String(error)) : null),
            h('div', { className: 'smp-dialogFoot' },
              h('span', { className: 'smp-dialogFootLabel' }, t('dialog.globalLabel')),
              h(ui.Switch, {
                checked: skill.enabled,
                onChange: (value) => onGlobalToggle(skill.name, value),
                label: t(skill.enabled ? 'row.disable' : 'row.enable'),
              }),
              h('button', { className: 'smp-btn', onClick: onClose }, t('dialog.close')))));
      }

      /** One workspace row inside the details popup. */
      function WorkspaceRow({ workspace, local, off, busy, onToggle, t }) {
        const disabled = busy || local || !workspace.exists;
        return h('div', { className: `smp-wsRow${workspace.exists ? '' : ' smp-wsRowMissing'}` },
          h('div', { className: 'smp-wsMain' },
            h('span', { className: 'smp-wsTitle', title: workspace.title }, workspace.title),
            h('span', { className: 'smp-wsPath', title: workspace.path }, workspace.path)),
          local ? h('span', { className: 'smp-wsBadge', title: t('dialog.localHint') }, t('dialog.local')) : null,
          !workspace.exists ? h('span', { className: 'smp-wsBadge' }, t('dialog.missing')) : null,
          h(ui.Switch, {
            checked: !off,
            onChange: (value) => onToggle(workspace.path, !value),
            label: t(off ? 'ws.enable' : 'ws.disable'),
            disabled,
          }));
      }

      /** The sidebar entry's decorative icon; the sidebar owns its label. */
      function PanelIcon({ size }) {
        return h(ui.IconSparkleRegular, { size });
      }

      ctx.slots.inject('main', () => ctx.slots.register({
        name: 'main',
        key: PANEL_ID,
        locale: NS,
        inject: () => ({ api, t, setLanguage }),
      }, SkillsPage), 'skill-manager: main panel');

      // Tasks sits at order 11; Skills takes the row right below it.
      ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
        name: 'sidebar.panellist',
        id: PANEL_ID,
        order: 12,
        locale: NS,
        label: () => t('panel'),
      }, PanelIcon), 'skill-manager: sidebar entry');
    }

    return { inject: ['slots', 'locale'], apply };
  }
});
