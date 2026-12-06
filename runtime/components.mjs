import { parseSpec, readSpecCommands, SpecError } from './spec.mjs';

const identifier = /^[a-z][\w-]*$/i;
const pathPattern = /^(?:[a-z\d][\w.-]*\/)*[a-z\d][\w.-]*\.gspec$/i;
const reusableCommands = new Set(['input', 'derive', 'cue', 'key', 'segment']);

export function componentImports(source) {
  const { commands } = readSpecCommands(source);
  const parts = commands.filter(({ name }) => name === 'use');
  const aliases = new Set();
  if (parts.length > 24) throw new SpecError(parts[24].line, '최대 24개의 구성요소를 연결하세요.');
  return parts.map(({ line, assignments }) => {
    const settings = new Map();
    for (const { word, line: row, column } of assignments) {
      const pair = /^([a-z]+)=([^\s=]+)$/i.exec(word);
      if (!pair || !['path', 'as', 'sync', 'anchor'].includes(pair[1]) || settings.has(pair[1])) {
        throw new SpecError(row, 'use에는 path, as, sync와 선택적 anchor를 지정하세요.', column);
      }
      settings.set(pair[1], pair[2]);
    }
    const path = settings.get('path');
    const alias = settings.get('as');
    const sync = settings.get('sync');
    const anchor = settings.get('anchor');
    if (!path || !pathPattern.test(path) || !alias || !identifier.test(alias) || aliases.has(alias) ||
        !sync?.startsWith('@') || !identifier.test(sync.slice(1)) || (anchor && !identifier.test(anchor))) {
      throw new SpecError(line, '구성요소 경로, 고유 별칭과 @마커를 확인하세요.');
    }
    aliases.add(alias);
    return { line, lastLine: assignments.at(-1).line, path, alias, sync, anchor };
  });
}

function componentRows(source, part) {
  const parsed = parseSpec(source);
  const phase = parsed.template?.phase;
  if (!phase || !parsed.cues.length || parsed.cues.some(({ sync }) => sync)) {
    throw new Error('구성요소는 template phase와 자체 마커에 연결되지 않은 cue가 필요합니다.');
  }
  const settings = readSpecCommands(source).commands;
  if (settings.some(({ name }) => !reusableCommands.has(name) && name !== 'timeline' && name !== 'template')) {
    throw new Error('구성요소는 cue, input, derive, key, segment로 구성하세요.');
  }
  const rename = (name) => part.alias + '_' + name;
  const localParameters = new Set([...Object.keys(parsed.inputs), ...(parsed.derived ?? []).map(({ name }) => name)]);
  const bind = (value) => value.replace(/\$([a-z][\w]*(?:-[\w]+)*)/gi,
    (token, name) => localParameters.has(name) ? '$' + rename(name) : token);
  let cueCount = 0;
  return settings.filter(({ name }) => reusableCommands.has(name)).map(({ name, assignments }) => {
    const fields = Object.fromEntries(assignments.map(({ word }) => {
      const key = word.slice(0, word.indexOf('='));
      const value = word.slice(key.length + 1);
      return [key, ['value', 'label', 'description', 'group'].includes(key) && name !== 'derive' ? value : bind(value)];
    }));
    if (fields.name) fields.name = rename(fields.name);
    if (fields.cue) fields.cue = rename(fields.cue);
    if (name === 'cue') {
      cueCount++;
      fields.name ||= rename('cue' + cueCount);
      fields.offset = fields.at;
      fields.at = '0ms';
      fields.sync = part.sync;
      if (!fields.target || fields.target === 'origin') {
        if (phase === 'impact' || phase === 'tail') fields.target = 'impact';
        if (phase === 'flight' && part.anchor) {
          fields.target = 'attached';
          fields.anchor = part.anchor;
          fields.follow = 'false';
        }
      }
    }
    return '  ' + [name, ...Object.entries(fields).map(([key, value]) => key + '=' + value)].join(' ');
  });
}

function expand(source, loadCached) {
  const imports = componentImports(source);
  if (!imports.length) return { text: source, blocks: [] };
  const { footer } = readSpecCommands(source);
  const lines = source.split(/\r?\n/);
  const blocks = [];
  const expanded = [];
  for (const part of imports) {
    try {
      const module = loadCached(part.path);
      if (typeof module !== 'string') throw new Error('구성요소 파일을 찾을 수 없습니다.');
      const rows = componentRows(module, part);
      const start = footer.number + expanded.length;
      blocks.push({ start, end: start + rows.length, part });
      expanded.push(...rows);
      for (let i = part.line - 1; i < part.lastLine; i++) lines[i] = '';
    } catch (error) {
      throw new SpecError(part.line, part.path + ': ' + error.message);
    }
  }
  lines.splice(footer.number - 1, 0, ...expanded);
  return { text: lines.join('\n'), blocks };
}

export function expandedSource(source, loadCached) {
  return expand(source, loadCached).text;
}

export function parseComposedSpec(source, loadCached) {
  const { text, blocks } = expand(source, loadCached);
  let effect;
  try { effect = parseSpec(text); }
  catch (error) {
    const imported = blocks.find(({ start, end }) => error.line >= start && error.line < end);
    if (imported) throw new SpecError(imported.part.line, imported.part.path + ': ' + error.message);
    throw error;
  }
  for (const row of [...(effect.cues ?? []), ...(effect.keyframes ?? []), ...(effect.segments ?? [])]) {
    const imported = blocks.find(({ start, end }) => row.line >= start && row.line < end);
    if (imported) row.component = imported.part;
  }
  return effect;
}

export async function projectBundleFiles(effect, source, { readComponent, readSprite, readAudio }) {
  const imports = componentImports(source);
  const parts = [...new Set(imports.map(({ path }) => path))];
  const media = [...effect.cues, ...(effect.motions ?? []), ...(effect.variants ?? []).map(({ overrides }) => overrides)];
  const sprites = new Set(media.map(({ sprite }) => sprite).filter(Boolean));
  const audio = new Set(media.flatMap(({ sample, sampleSet, farSample }) => [sample, farSample, ...(sampleSet ?? [])]).filter(Boolean));
  const encoder = new TextEncoder();
  const files = [];
  const aliases = new Map();
  const occupied = new Set(sprites);
  for (const path of sprites) {
    let name = path;
    if (path.startsWith('sprite-samples/')) {
      const basename = path.slice('sprite-samples/'.length).slice(0, -'.sprite.json'.length).slice(0, 48);
      let index = 1;
      do { name = 'sprites/bundled-' + basename + '-' + index++ + '.sprite.json'; } while (occupied.has(name));
      occupied.add(name);
      aliases.set(path, name);
    }
    files.push({ name, bytes: encoder.encode(JSON.stringify(await readSprite(path))) });
  }
  for (const path of audio) files.push({ name: path, bytes: new Uint8Array(await readAudio(path)) });
  for (const [index, path] of parts.entries()) {
    const name = 'components/part-' + (index + 1) + '.gspec';
    let text = await readComponent(path);
    for (const [remote, local] of aliases) text = text.replaceAll('sprite=' + remote, 'sprite=' + local);
    files.push({ name, bytes: encoder.encode(text) });
  }
  const localParts = new Map(parts.map((path, index) => [path, 'components/part-' + (index + 1) + '.gspec']));
  for (const [remote, local] of aliases) source = source.replaceAll('sprite=' + remote, 'sprite=' + local);
  const lines = source.split(/\r?\n/);
  for (const { line, lastLine, path } of imports) {
    for (let i = line - 1; i < lastLine; i++) lines[i] = lines[i].replace('path=' + path, 'path=' + localParts.get(path));
  }
  source = lines.join('\n');
  files.push({ name: effect.name + '.gspec', bytes: encoder.encode(source) });
  return files;
}
