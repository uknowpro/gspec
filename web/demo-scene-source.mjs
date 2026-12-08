import { readSpecCommands } from '../runtime/spec.mjs';
import { demoSettings, demoSpritePath } from '../runtime/demo-character.mjs';

const units = { x: 'px', y: 'px', scale: '%', angle: 'deg', elevation: 'px' };
const attributes = { sprite: 'character', role: 'sceneRole', x: 'x', y: 'y', scale: 'scale', angle: 'angle', flip: 'flip',
  anchor: 'anchor', socket: 'socket', align: 'align', anchorClock: 'anchorClock', elevation: 'elevation', actionMarker: 'actionMarker', groundMode: 'groundMode' };

function castFields(item) {
  return Object.entries(attributes).filter(([field]) => item[field] !== undefined).map(([field, key]) => {
    const value = item[field];
    return [key, units[field] ? value + units[field] : field === 'sprite' ? JSON.stringify(value) : String(value)];
  });
}

export function appendDemoScene(source, settings, resolvedPaths) {
  const { commands, footer } = readSpecCommands(source);
  const rows = source.split(/\r?\n/);
  const scenes = new Set(commands.filter(({ name }) => name === 'scene').map(({ assignments }) => assignments[0].word.slice(5)));
  const data = demoSettings(settings);
  const cast = ['caster', 'target'].flatMap((role) => {
    const slot = data[role];
    const sprite = slot.sprite || resolvedPaths[role];
    return demoSpritePath(sprite) ? [{ ...slot, name: role, role, sprite }] : [];
  });
  if (!cast.length) throw new Error('장면에 사용할 캐릭터를 먼저 선택하세요.');
  if (scenes.size >= 12) throw new Error('한 문서에 장면을 최대 12개 작성할 수 있습니다.');
  let next = scenes.size + 1;
  while (scenes.has('preview-' + next)) next++;
  const name = 'preview-' + next;
  const block = ['', '  scene "' + name + '" {', '    background = stage',
    ...cast.flatMap((item) => ['    cast "' + item.name + '" {', ...castFields(item).map(([key, value]) => '      ' + key + ' = ' + value), '    }']), '  }'];
  rows.splice(footer.number - 1, 0, ...block);
  return { name, source: rows.join('\n') };
}

export function editDemoCast(source, scene, item, previous, { allScenes = false } = {}) {
  const matches = readSpecCommands(source).commands.filter(({ name, block, assignments }) => name === 'cast' && block &&
    assignments.some(({ word }) => word === 'name=' + item.name));
  const current = matches.find(({ assignments }) => assignments.some(({ word }) => word === 'sceneName=' + scene));
  if (!current) throw new Error('편집 가능한 배역 블록을 찾을 수 없습니다.');
  const rows = source.split(/\r?\n/);
  const fields = castFields(previous ? Object.fromEntries(Object.entries(item).filter(([key, value]) => value !== previous[key])) : item);
  for (const command of allScenes ? matches.reverse() : [current]) {
    const inserts = [];
    for (const [key, value] of fields) {
      const existing = command.assignments.find(({ word }) => word.startsWith(key + '='));
      if (existing?.source) {
        const { start, end } = existing.source;
        const row = rows[existing.line - 1];
        rows[existing.line - 1] = row.slice(0, start) + value + row.slice(end);
      } else {
        inserts.push(key + ' = ' + value);
      }
    }
    const margin = /^[ \t]*/.exec(rows[command.line - 1])[0] + '  ';
    rows.splice(command.block.end - 1, 0, ...inserts.map((row) => margin + row));
  }
  return rows.join('\n');
}
