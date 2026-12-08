const containers = new Set(['cuegroup', 'repeat']);
const setting = ({ word }) => word.slice(0, word.indexOf('='));
const content = ({ word }) => word.slice(word.indexOf('=') + 1);
const fields = (row) => Object.fromEntries(row.assignments.map((entry) => [setting(entry), content(entry)]));
const identifier = /^[a-z][\w-]*$/i;

export function compileCueGroups(commands, SpecError) {
  if (!commands.some(({ name }) => containers.has(name))) return commands;
  const fps = Number(fields(commands.find(({ name }) => name === 'timeline') ?? { assignments: [] }).fps ?? 60);
  const groups = new Map();
  const namedGroups = new Set();
  const copies = new Map();
  const make = (key, value, line) => ({ word: `${key}=${value}`, line, column: 1 });
  let total = 0;
  for (const command of commands) {
    if (!containers.has(command.name)) continue;
    const { line, assignments, block } = command;
    const metadata = assignments.filter(({ inherited }) => !inherited);
    const values = fields({ assignments: metadata });
    const { name, enabled, offsets } = values;
    const isRepeat = command.name === 'repeat';
    const allowed = isRepeat ? ['name', 'offsets'] : ['name', 'enabled'];
    if (!identifier.test(name ?? '') || namedGroups.has(name) || metadata.some((entry) => !allowed.includes(setting(entry))) ||
        metadata.length !== new Set(metadata.map(setting)).size) throw new SpecError(line, 'Use a unique group name and valid group settings.');
    namedGroups.add(name);
    const parent = groups.get(block?.groupLine);
    let times;
    if (isRepeat) {
      times = offsets?.split(',').map((entry) => {
        const time = /^(\d+(?:\.\d+)?)(ms|s|f)$/.exec(entry);
        return time ? Number(time[1]) * (time[2] === 'ms' ? 1 : time[2] === 's' ? 1000 : 1000 / fps) : NaN;
      });
      if (!times?.length || times.length > 24 || times.some((time, i) => !Number.isFinite(time) || time > 120000 || i > 0 && times[i - 1] >= time)) {
        throw new SpecError(line, 'Use up to 24 distinct, increasing ms, s, or frame offsets.');
      }
    }
    const defaults = new Map(parent?.defaults);
    const local = new Set();
    for (const entry of assignments.filter(({ inherited }) => inherited)) {
      const key = setting(entry);
      if (local.has(key)) throw new SpecError(entry.line, 'Duplicate group default ' + key + '.', entry.column);
      local.add(key);
      defaults.set(key, { ...entry, origin: name });
    }
    groups.set(line, { name, defaults, enabled: [parent?.enabled, enabled].filter(Boolean).join(','), times });
  }
  for (const command of commands) {
    if (command.name !== 'cue') continue;
    const group = groups.get(command.block?.groupLine);
    if (!group) continue;
    const items = fields(command);
    if (!items.name) throw new SpecError(command.line, 'Give a grouped cue its own name.');
    if (copies.has(items.name)) throw new SpecError(command.line, 'Duplicate grouped cue ' + items.name + '.');
    const copiesFor = (group.times ?? [0]).map((time, i) => ({
      name: group.times ? `${group.name}_${items.name}_${i + 1}` : items.name, time,
    }));
    total += copiesFor.length;
    if (total > 512) throw new SpecError(command.line, 'Groups can expand to at most 512 cues.');
    copies.set(items.name, { group, copiesFor });
  }
  return commands.flatMap((command) => {
    if (containers.has(command.name)) return [];
    const items = fields(command);
    const shape = command.name === 'cue' ? copies.get(items.name) : ['key', 'segment'].includes(command.name) ? copies.get(items.cue) : undefined;
    if (!shape) return [command];
    const { line } = command;
    return shape.copiesFor.map(({ name, time }) => {
      const primary = command.name === 'cue';
      const label = primary ? 'name' : 'cue';
      const own = command.assignments.map((entry) => setting(entry) === label ? { ...entry, word: `${label}=${name}` } : entry);
      const defaults = primary ? [...shape.group.defaults.values()].filter((entry) => !Object.hasOwn(items, setting(entry))) : [];
      const when = [shape.group.enabled, items.enabled].filter(Boolean).join(',');
      const assignments = [...defaults, ...own.filter((entry) => !primary || setting(entry) !== 'enabled')];
      if (primary && when) assignments.push(make('enabled', when, line));
      if (primary && time) {
        if (items.repeatOffset) throw new SpecError(line, 'A repeated cue inherits its offset from the enclosing repeat block.');
        assignments.push(make('repeatOffset', `${Number(time.toPrecision(14))}ms`, line));
      }
      return { ...command, assignments, ...(primary && { lineage: { group: shape.group.name, template: items.name, offset: time } }) };
    });
  });
}

export function cueEnabled(cue, lookup) {
  return (cue.enabled ?? []).every(([name, value]) => String(lookup(name).value) === value);
}
