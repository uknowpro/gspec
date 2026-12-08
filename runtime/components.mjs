import { effectBlockFields, parseSpec, readSpecCommands, resolveFields, resolveMarkerTimes, SpecError } from './spec.mjs';
import { resolveParameters } from './parameters.mjs';
import { motionSpriteDefinitions } from './actor-rig.mjs';
import { formatEffectBlocks } from './spec-authoring.mjs';
import { compileCueGroups } from './grouped-cues.mjs';

const identifier = /^[a-z][\w-]*$/i;
const pathPattern = /^(?:[a-z\d][\w.-]*\/)*[a-z\d][\w.-]*\.gspec$/i;
const reusableCommands = new Set(['input', 'derive', 'require', 'marker', 'order', 'cue', 'key', 'segment']);
const phases = new Set(['cast', 'flight', 'impact', 'tail']);
const maximumDepth = 8;
const maximumParts = 64;

export function componentImports(source) {
  const { commands } = readSpecCommands(source);
  const parts = commands.filter(({ name }) => name === 'use');
  const aliases = new Set();
  if (parts.length > 24) throw new SpecError(parts[24].line, '최대 24개의 구성요소를 연결하세요.');
  return parts.map(({ line, assignments, block, end }) => {
    const settings = new Map();
    for (const { word, line: row, column } of assignments) {
      const pair = /^([a-z]+)=([^\s=]+)$/i.exec(word);
      if (!pair || !effectBlockFields('use').keys.includes(pair[1]) || settings.has(pair[1])) {
        throw new SpecError(row, 'use에는 path, as, sync와 선택적 anchor, inputs를 지정하세요.', column);
      }
      settings.set(pair[1], pair[2]);
    }
    const path = settings.get('path');
    const alias = settings.get('as');
    const sync = settings.get('sync');
    const anchor = settings.get('anchor');
    const version = settings.get('revision');
    if (!path || !pathPattern.test(path) || !alias || !identifier.test(alias) || aliases.has(alias) ||
        !sync?.startsWith('@') || !identifier.test(sync.slice(1)) || (anchor && !identifier.test(anchor))) {
      throw new SpecError(line, '구성요소 경로, 고유 별칭과 @마커를 확인하세요.');
    }
    aliases.add(alias);
    if (version && !/^[1-9]\d{0,5}$/.test(version)) throw new SpecError(line, 'Use a positive integer component revision.');
    const inputs = {};
    for (const binding of settings.get('inputs')?.split(',') ?? []) {
      const pair = /^([a-z][\w-]*):([^\s,=]+)$/i.exec(binding);
      if (!pair || Object.hasOwn(inputs, pair[1])) throw new SpecError(line, 'use inputs에는 서로 다른 이름:값을 지정하세요.');
      Object.defineProperty(inputs, pair[1], { value: pair[2], enumerable: true });
    }
    return { line, lastLine: block?.end ?? end, path, alias, sync, anchor, ...(version && { revision: Number(version) }), ...(Object.keys(inputs).length && { inputs }) };
  });
}

function fieldsOf(assignments = []) {
  const fields = Object.create(null);
  for (const { word } of assignments) {
    const index = word.indexOf('=');
    const key = word.slice(0, index);
    if (index <= 0 || !/^\w+$/.test(key) || Object.hasOwn(fields, key)) throw new Error('구성요소 설정에는 고유한 이름=값을 사용하세요.');
    fields[key] = word.slice(index + 1);
  }
  return fields;
}

export function componentContract(source) {
  const { commands } = readSpecCommands(source);
  return contractFor(commands);
}

function contractFor(commands) {
  const row = commands.find(({ name }) => name === 'template');
  const template = fieldsOf(row?.assignments);
  if (template.requires && template.requires !== 'anchor') throw new SpecError(row.line, 'A component can require an anchor.');
  const declared = (type) => commands.filter(({ name }) => name === type)
    .map(({ assignments }) => fieldsOf(assignments).name);
  const names = (key) => {
    const values = template[key]?.split(',') ?? [];
    if (values.length > 64 || new Set(values).size !== values.length || values.some((value) => !identifier.test(value))) {
      throw new SpecError(row?.line ?? 1, 'Use distinct names for ' + key + '.');
    }
    return values;
  };
  const markers = declared('marker');
  const exports = template.exportMarkers ? names('exportMarkers') : markers;
  const inputs = declared('input');
  const publicInputs = template.exportInputs ? names('exportInputs') : inputs;
  const exposed = names('exportValues');
  const locals = [...inputs, ...declared('derive')];
  const missing = [...exports.filter((name) => !markers.includes(name)), ...publicInputs.filter((name) => !inputs.includes(name)),
    ...exposed.filter((name) => !locals.includes(name))];
  if (missing.length) throw new SpecError(row.line, 'Unknown exported component markers: ' + missing.join(', ') + '.');
  return { phase: template.phase, inputs, markers: exports, anchors: names('compatibleAnchors'), needsAnchor: template.requires === 'anchor',
    ...(template.exportInputs && { publicInputs }), ...(template.exportValues && { values: exposed }), ...(template.revision && { revision: Number(template.revision) }) };
}

function localTime(value, fps) {
  const match = /^(-?\d+(?:\.\d+)?)f$/.exec(value);
  return match ? `${Number((Number(match[1]) * 1000 / fps).toFixed(9))}ms` : value;
}

function verifyComponentExports(source, part, childSource) {
  const { commands: child } = readSpecCommands(childSource);
  const contract = contractFor(child);
  const local = (kind) => child.filter(({ name }) => name === kind).map(({ assignments }) => fieldsOf(assignments).name);
  const sources = [
    ...local('marker').filter((name) => !contract.markers.includes(name)).map((name) => '@' + part.alias + '_' + name),
    ...(contract.publicInputs || contract.values ? [...contract.inputs, ...local('derive')]
      .filter((name) => !(contract.publicInputs ?? contract.inputs).includes(name) && !contract.values?.includes(name))
      .map((name) => '$' + part.alias + '_' + name) : []),
  ];
  if (!sources.length) return;
  for (const command of readSpecCommands(source).commands) for (const property of command.assignments) {
    const [key] = property.word.split('=', 1);
    if (['text', 'label', 'description'].includes(key)) continue;
    const value = property.word.slice(key.length + 1);
    for (const token of sources) {
      const index = value.indexOf(token);
      if (index >= 0 && !/[\w-]/.test(value[index + token.length] ?? '')) {
        throw new SpecError(property.line, `Component ${part.path} does not expose ${token}.`, property.column);
      }
    }
  }
}

function componentRows(source, part, loadCached, chain, counter) {
  if (chain.includes(part.path) || chain.length >= maximumDepth) throw new Error('구성요소 경로가 순환하거나 중첩 깊이가 너무 큽니다. ' + [...chain, part.path].join(' → '));
  if (++counter.count > maximumParts) throw new Error('구성요소는 최대 64개까지 연결할 수 있습니다.');
  const { commands: authored } = readSpecCommands(source);
  const commands = compileCueGroups(authored, SpecError);
  const nested = componentImports(source);
  const contract = contractFor(commands);
  if (part.revision != null && part.revision !== (contract.revision ?? 1)) {
    throw new Error(`Component revision ${part.revision} was requested, but ${part.path} has revision ${contract.revision ?? 1}.`);
  }
  const timeline = fieldsOf(commands.find(({ name }) => name === 'timeline')?.assignments);
  const { phase } = contract;
  if (!phases.has(phase) || !timeline.length || !nested.length && !commands.some(({ name }) => name === 'cue')) {
    throw new Error('구성요소는 template phase, timeline과 cue 또는 중첩 use가 필요합니다.');
  }
  if (contract.needsAnchor && !part.anchor) throw new Error('구성요소를 연결할 때 anchor를 지정하세요.');
  if (part.anchor && contract.anchors.length && !contract.anchors.includes(part.anchor)) {
    throw new Error('Compatible component anchors: ' + contract.anchors.join(', ') + '.');
  }
  if (commands.some(({ name }) => !reusableCommands.has(name) && !['timeline', 'template', 'use'].includes(name))) {
    throw new Error('구성요소에 적용할 수 없는 명령입니다.');
  }
  const fps = Number(timeline.fps ?? 60);
  if (!Number.isInteger(fps) || fps < 1 || fps > 240) throw new Error('구성요소 FPS는 1–240 사이여야 합니다.');
  const rename = (name) => part.alias + '_' + name;
  const localInputs = new Set(contract.inputs);
  const localParameters = new Set([...localInputs, ...commands.filter(({ name }) => name === 'derive').map(({ assignments }) => fieldsOf(assignments).name)]);
  for (const name of Object.keys(part.inputs ?? {})) if (!(contract.publicInputs ?? contract.inputs).includes(name)) throw new Error(`Component input ${name} is unavailable.`);
  const bind = (value) => value.replace(/\$([a-z][\w]*(?:-[\w]+)*)/gi,
    (token, name) => localParameters.has(name) || nested.some(({ alias }) => name.startsWith(alias + '_')) ? '$' + rename(name) : token);
  let cueCount = 0;
  const rows = commands.filter(({ name }) => reusableCommands.has(name)).map(({ name, assignments }) => {
    const fields = fieldsOf(assignments);
    for (const [key, value] of Object.entries(fields)) {
      if (!['label', 'description', 'group'].includes(key) && (key !== 'value' || name === 'derive')) fields[key] = bind(value);
      if (['at', 'length', 'lifetime', 'every', 'offset', 'hold', 'delay', 'attack', 'release', 'echoGap', 'echoLife'].includes(key)) fields[key] = localTime(fields[key], fps);
    }
    if (name === 'input' && Object.hasOwn(part.inputs ?? {}, fields.name)) {
      const value = part.inputs[fields.name];
      if (value.startsWith('$')) fields.binding = value;
      else fields.default = value;
    }
    if (name === 'input' && contract.publicInputs && !contract.publicInputs.includes(fields.name)) fields.private = 'true';
    if (fields.visibleWhen) fields.visibleWhen = rename(fields.visibleWhen);
    if (fields.enabled) fields.enabled = fields.enabled.split(',').map(rename).join(',');
    if (fields.name) fields.name = rename(fields.name);
    if (fields.cue) fields.cue = rename(fields.cue);
    if (name === 'order') fields.ordered = fields.ordered.split(',').map(rename).join(',');
    if (name === 'marker') {
      if (fields.sync) fields.sync = '@' + rename(fields.sync.slice(1));
      else {
        if (!fields.at) throw new Error('구성요소 마커에는 at 또는 sync가 필요합니다.');
        fields.sync = part.sync;
        fields.offset = fields.at;
        delete fields.at;
      }
    }
    if (name === 'cue') {
      cueCount++;
      fields.name ||= rename('cue' + cueCount);
      if (fields.spawnFrom) {
        fields.spawnFrom = rename(fields.spawnFrom);
        return ['  ' + [name, ...Object.entries(fields).map(([key, value]) => key + '=' + value)].join(' ')];
      }
      if (fields.sync?.startsWith('@')) fields.sync = '@' + rename(fields.sync.slice(1));
      else if (fields.sync) fields.sync = rename(fields.sync);
      else {
        if (!fields.at) throw new Error('구성요소 cue에는 at이 필요합니다.');
        fields.offset = fields.at;
        fields.sync = part.sync;
      }
      fields.at = '0ms';
      if (!fields.target || fields.target === 'origin') {
        if (phase === 'impact' || phase === 'tail') fields.target = 'impact';
        if (phase === 'flight' && part.anchor) {
          fields.target = 'attached';
          fields.anchor = part.anchor;
          fields.follow = 'false';
        }
      }
    }
    if (name === 'key' && fields.property && fields.value) fields.value = localTime(fields.value, fps);
    return ['  ' + [name, ...Object.entries(fields).map(([key, value]) => key + '=' + value)].join(' ')];
  });
  for (const child of nested) {
    const module = loadCached(child.path);
    if (typeof module !== 'string') throw new Error(`${child.path}: 구성요소 파일을 찾을 수 없습니다.`);
    verifyComponentExports(source, child, module);
    rows.push(...componentRows(module, { ...child, alias: rename(child.alias), sync: '@' + rename(child.sync.slice(1)),
      ...(child.inputs && { inputs: Object.fromEntries(Object.entries(child.inputs).map(([key, value]) => [key, bind(value)])) }),
      anchor: child.anchor ?? part.anchor }, loadCached, [...chain, part.path], counter));
  }
  return rows.flat();
}

export function missingComponentPaths(source, loadCached) {
  const visited = new Set();
  const missing = [];
  function walk(text) {
    for (const { path } of componentImports(text)) {
      if (visited.has(path)) continue;
      if (visited.size >= maximumParts) throw new Error('구성요소 파일은 최대 64개까지 연결할 수 있습니다.');
      visited.add(path);
      const module = loadCached(path);
      if (typeof module === 'string') walk(module);
      else missing.push(path);
    }
  }
  walk(source);
  return missing;
}

function expand(source, loadCached) {
  const imports = componentImports(source);
  if (!imports.length) return { text: source, blocks: [] };
  const { footer } = readSpecCommands(source);
  const lines = source.split(/\r?\n/);
  const blocks = [];
  const expanded = [];
  const counter = { count: 0 };
  for (const part of imports) {
    try {
      const module = loadCached(part.path);
      if (typeof module !== 'string') throw new Error('구성요소 파일을 찾을 수 없습니다.');
      verifyComponentExports(source, part, module);
      const rows = componentRows(module, part, loadCached, [], counter);
      const start = footer.number + expanded.length;
      blocks.push({ start, end: start + rows.length, part });
      expanded.push(...rows);
      for (let i = part.line - 1; i < part.lastLine; i++) lines[i] = '';
    } catch (error) {
      if (error instanceof SpecError && error.line !== part.line && error.message.startsWith(`Component ${part.path} does not expose`)) throw error;
      throw new SpecError(part.line, part.path + ': ' + error.message);
    }
  }
  lines.splice(footer.number - 1, 0, ...expanded);
  return { text: lines.join('\n'), blocks };
}

export function expandedSource(source, loadCached) {
  const { text } = expand(source, loadCached);
  const { name, commands } = readSpecCommands(text);
  const compiled = compileCueGroups(commands, SpecError);
  if (compiled === commands) return text;
  return ['gspec 1', '', `effect "${name}" {`, ...compiled.map(({ name, assignments }) => `  ${name} ` + assignments.map(({ word }) => word).join(' ')), '}', ''].join('\n');
}

export function renameComponentAlias(source, previous, replacement) {
  if (!identifier.test(replacement) || previous === replacement) throw new Error('Provide a different component alias.');
  const imports = componentImports(source);
  const target = imports.find(({ alias }) => alias === previous);
  if (!target || imports.some(({ alias }) => alias === replacement)) throw new Error('The selected alias is missing or the new alias is already in use.');
  const prefix = new RegExp(`(?<![\\w-])${previous}_`, 'g');
  const symbolic = /^(?:as|sync|name|cue|spawnFrom|inputs|binding|at|offset|enabled|value|formula|left|right|ordered|exportMarkers|exportValues)$/;
  const rows = source.split(/\r?\n/);
  let offset = 0;
  const offsets = rows.map((row) => { const start = offset; offset += row.length + 1; return start; });
  const ranges = [];
  for (const command of readSpecCommands(source).commands) for (const property of command.assignments) {
    const key = property.word.split('=', 1)[0];
    if (!symbolic.test(key) && !property.word.includes('$' + previous + '_')) continue;
    if (['text', 'label', 'description'].includes(key)) continue;
    if (!property.source && !rows[property.line - 1].startsWith(key + '=', property.column - 1)) continue;
    const start = offsets[property.line - 1] + (property.source?.start ?? property.column + key.length);
    const lastLine = (property.source?.endLine ?? property.line) - 1;
    const end = offsets[lastLine] + (property.source?.end ?? property.column - 1 + property.word.length);
    if (end > start) ranges.push({ start, end, alias: command.name === 'use' && command.line === target.line && key === 'as' });
  }
  let text = rows.join('\n');
  for (const { start, end, alias } of ranges.sort((a, b) => b.start - a.start)) {
    const raw = text.slice(start, end);
    const value = alias ? raw.replace(previous, replacement) : raw.replace(prefix, replacement + '_');
    text = text.slice(0, start) + value + text.slice(end);
  }
  return source.includes('\r\n') ? text.replace(/\n/g, '\r\n') : text;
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

export function isolateCues(source, names) {
  const selected = new Set(names);
  if (!selected.size) throw new Error('이름이 있는 레이어를 선택하세요.');
  const effect = parseSpec(source);
  for (const name of names) if (!effect.cues.some((cue) => cue.name === name)) throw new Error(`레이어를 찾을 수 없습니다: ${name}`);
  let changed;
  do {
    changed = false;
    for (const cue of [...effect.cues, ...(effect.variants ?? []).map(({ cue, overrides }) => ({ name: cue, ...overrides }))]) {
      const sources = [cue.spawnFrom, cue.sync && !cue.sync.startsWith('@') && cue.sync.split('.')[0]];
      for (const parent of sources) if (parent && selected.has(cue.name) && !selected.has(parent)) {
        selected.add(parent);
        changed = true;
      }
    }
  } while (changed);
  const { name, commands } = readSpecCommands(source);
  const kept = commands.filter(({ name: command, assignments }) => {
    const fields = fieldsOf(assignments);
    if (command === 'cue') return selected.has(fields.name);
    if (['variant', 'key', 'segment'].includes(command)) return selected.has(fields.cue);
    return command !== 'preset';
  });
  const text = ['gspec 1', `effect ${name}_selection {`, ...kept.map(({ name: command, assignments }) =>
    `  ${command} ${assignments.map(({ word }) => word).join(' ')}`), '}', ''].join('\n');
  parseSpec(text);
  return formatEffectBlocks(text);
}

export function extractComponent(source, names, phase) {
  if (!phases.has(phase)) throw new Error('구성요소 단계가 올바르지 않습니다.');
  const selected = isolateCues(source, names);
  const effect = parseSpec(selected);
  const lookup = resolveParameters(effect);
  const markers = resolveMarkerTimes(effect, lookup);
  const times = new Map(effect.cues.map((cue) => {
    const { at, sync, offset } = resolveFields(cue, lookup);
    if (cue.onState || cue.onPhase || cue.flightOnly || cue.motion || sync && !sync.startsWith('@')) {
      throw new Error('상태·모션 또는 스프라이트 타임라인에 의존하는 레이어는 연결된 코드로 저장하세요.');
    }
    const time = sync ? markers.get(sync.slice(1)) + (offset ?? 0) : at;
    if (!Number.isFinite(time)) throw new Error('실행 중 계산되는 마커는 연결된 코드로 저장하세요.');
    return [cue.name, time];
  }));
  const first = Math.min(...times.values());
  const { name, commands } = readSpecCommands(selected);
  const lines = commands.filter(({ name: command }) => ['timeline', 'input', 'derive', 'require', 'cue', 'key', 'segment'].includes(command))
    .map(({ name: command, assignments }) => {
      const fields = fieldsOf(assignments);
      if (command === 'cue' && !fields.spawnFrom) {
        fields.at = `${Number((times.get(fields.name) - first).toFixed(6))}ms`;
        delete fields.sync;
        delete fields.offset;
      }
      return `  ${command} ${Object.entries(fields).map(([key, value]) => `${key}=${value}`).join(' ')}`;
    });
  const text = ['gspec 1', `effect ${name} {`, `  template phase=${phase}`, ...lines, '}', ''].join('\n');
  parseSpec(text);
  return formatEffectBlocks(text);
}

async function stashComponentSources(source, readComponent) {
  const parts = new Map();
  async function walk(text, chain) {
    for (const { path } of componentImports(text)) {
      if (chain.includes(path) || chain.length >= maximumDepth) throw new Error(`구성요소가 순환하거나 너무 깊습니다: ${path}`);
      if (parts.has(path)) continue;
      if (parts.size >= maximumParts) throw new Error('구성요소 파일은 최대 64개까지 포함할 수 있습니다.');
      const content = await readComponent(path);
      parts.set(path, content);
      await walk(content, [...chain, path]);
    }
  }
  await walk(source, []);
  return parts;
}

async function checksum(bytes) {
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

export async function inspectDependencyLock(lock, readFile) {
  if (lock?.version !== 1 || !Array.isArray(lock.files) || lock.files.length > 256) throw new Error('지원하지 않는 의존 파일 목록입니다.');
  const results = [];
  const seen = new Set();
  for (const { path, sha256 } of lock.files) {
    if (typeof path !== 'string' || !/^(?:[\w.-]+\/)*[\w.-]+$/.test(path) || path.split('/').some((part) => part === '.' || part === '..') ||
        !/^[a-f\d]{64}$/.test(sha256) || seen.has(path)) throw new Error('의존 파일 경로나 체크섬이 올바르지 않습니다.');
    seen.add(path);
    try { results.push({ path, status: await checksum(await readFile(path)) === sha256 ? 'same' : 'changed' }); }
    catch { results.push({ path, status: 'missing' }); }
  }
  return results;
}

export function effectMediaReferences(effect) {
  const media = [...effect.cues, ...motionSpriteDefinitions(effect), ...(effect.variants ?? []).map(({ overrides }) => overrides)];
  const cast = (effect.demoScenes ?? []).flatMap((scene) => scene.cast.map(({ sprite }) => sprite));
  const sounds = media.flatMap(({ sample, sampleSet, farSample, textureSample }) => [sample, ...(sampleSet ?? []), farSample, textureSample]).filter(Boolean);
  const templates = sounds.filter((path) => path.startsWith('$'));
  const resolvedSounds = [];
  if (templates.length) for (const entries of [{}, ...(effect.presets ?? []).map(({ inputs }) => inputs)]) {
    const lookup = resolveParameters(effect, entries);
    for (const reference of templates) {
      const [name, member] = reference.slice(1).split('.');
      const { value } = lookup(name, member);
      if (typeof value === 'string' && /\.wav$/i.test(value)) resolvedSounds.push(value);
    }
  }
  return {
    spritePaths: new Set([...media.flatMap(({ sprite, maskWith, areaStencil }) => [sprite, maskWith, areaStencil]), ...cast].filter(Boolean)),
    castPaths: new Set(cast.filter(Boolean)),
    soundPaths: new Set([...sounds.filter((path) => !path.startsWith('$')), ...resolvedSounds]),
  };
}

export async function projectBundleFiles(effect, source, { readComponent, readSprite, readAudio, lock = false }) {
  const { spritePaths: sprites, soundPaths: audio } = effectMediaReferences(effect);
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
  const parts = await stashComponentSources(source, readComponent);
  const localParts = new Map([...parts.keys()].map((path, index) => [path, 'components/part-' + (index + 1) + '.gspec']));
  function rewrite(text) {
    if (!aliases.size && !localParts.size) return text;
    const rows = text.split(/\r?\n/);
    const edits = [];
    for (const command of readSpecCommands(text).commands) for (const assignment of command.assignments) {
      const { line, column, word, source: range } = assignment;
      const equals = word.indexOf('=');
      const field = word.slice(0, equals);
      const value = word.slice(equals + 1);
      const local = command.name === 'use' && field === 'path' ? localParts.get(value)
        : ['sprite', 'mirrorSprite', 'maskWith', 'areaStencil'].includes(field) || (command.name === 'cast' && field === 'character')
          ? aliases.get(value) : undefined;
      if (!local) continue;
      const start = range?.start ?? column + equals;
      const end = range?.end ?? start + value.length;
      edits.push({ line, start, end, value: range?.quoted ? JSON.stringify(local) : local });
    }
    edits.sort((a, b) => b.line - a.line || b.start - a.start);
    for (const { line, start, end, value } of edits) {
      const row = rows[line - 1];
      rows[line - 1] = row.slice(0, start) + value + row.slice(end);
    }
    return rows.join(text.includes('\r\n') ? '\r\n' : '\n');
  }
  for (const [path, text] of parts) files.push({ name: localParts.get(path), bytes: encoder.encode(rewrite(text)) });
  files.push({ name: effect.name + '.gspec', bytes: encoder.encode(rewrite(source)) });
  if (lock) {
    const entries = [];
    for (const { name, bytes } of files) entries.push({ path: name, sha256: await checksum(bytes) });
    files.push({ name: 'gspec-lock.json', bytes: encoder.encode(JSON.stringify({ version: 1, files: entries }, null, 2)) });
  }
  return files;
}
