// Level batches: one export job rendered at several game-side levels.
// `levels` lists integers (applied to the `levelInput` input, default "level") or objects
// { level, inputs, preset, variant } for levels that need more than one input changed.

const MAX_LEVELS = 16;
const folderName = /^[a-z][a-z0-9_-]{0,63}(?:\/[a-z][a-z0-9_-]{0,63})*$/i;

export function expandLevelJobs(job) {
  const { levels, levelInput = 'level', ...rest } = job ?? {};
  if (!Array.isArray(levels) || levels.length < 1 || levels.length > MAX_LEVELS) {
    throw new RangeError(`levels must list 1–${MAX_LEVELS} levels.`);
  }
  if (rest.resolutions != null) throw new TypeError('levels cannot be combined with resolutions; use one job per resolution.');
  if (typeof levelInput !== 'string' || !levelInput) throw new TypeError('levelInput must name an input.');
  if (rest.inputs != null && (typeof rest.inputs !== 'object' || Array.isArray(rest.inputs))) throw new TypeError('Job inputs must be an object.');
  const base = rest.outputDir || 'levels';
  if (!folderName.test(base)) throw new RangeError('Use a relative output folder.');
  const seen = new Set();
  return levels.map((item) => {
    const spec = typeof item === 'number' ? { level: item } : item;
    if (!spec || typeof spec !== 'object' || Array.isArray(spec)) throw new TypeError('Each level is a number or an object with a level.');
    const { level, inputs, ...overrides } = spec;
    if (!Number.isInteger(level) || level < 0 || level > 999) throw new RangeError('Levels are integers from 0 to 999.');
    if (seen.has(level)) throw new RangeError(`Level ${level} is listed twice.`);
    seen.add(level);
    for (const key of Object.keys(overrides)) {
      if (!['preset', 'variant', 'material', 'trigger', 'event'].includes(key)) throw new RangeError(`Unsupported level field: ${key}`);
    }
    if (inputs != null && (typeof inputs !== 'object' || Array.isArray(inputs))) throw new TypeError('Level inputs must be an object.');
    // A level that names a preset takes its inputs from the preset; otherwise set the level input.
    const levelInputs = overrides.preset == null ? { [levelInput]: level } : {};
    return { level, job: { ...rest, ...overrides, inputs: { ...rest.inputs, ...levelInputs, ...inputs },
      outputDir: `${base}/level-${level}` } };
  });
}

const relative = (from, to) => {
  const a = from.split('/').slice(0, -1);
  const b = to.split('/');
  let shared = 0;
  while (shared < a.length && shared < b.length - 1 && a[shared] === b[shared]) shared++;
  return [...Array(a.length - shared).fill('..'), ...b.slice(shared)].join('/');
};

// Archive paths in the manifest are relative to the manifest so the output folder can move.
export function levelManifest({ effect, source, levelInput = 'level', manifestPath, levels }) {
  return {
    version: 1,
    kind: 'gspec-levels',
    effect,
    source,
    input: levelInput,
    levels: levels.map(({ level, output }) => ({ level, archive: relative(manifestPath, output) }))
      .sort((a, b) => a.level - b.level),
  };
}

export function levelManifestName(job, effect) {
  return `${job.outputDir || 'levels'}/${effect}.levels.json`;
}

// Runs each level through `exportOne` and records a `.levels.json` manifest with `save`.
export async function exportLevelJobs(job, { exportOne, effectName, save, outputPath = (name) => name }) {
  const expanded = expandLevelJobs(job);
  const out = [];
  for (const { level, job: levelJob } of expanded) {
    const result = await exportOne(levelJob);
    out.push({ level, ...result });
    if (result?.error) return { error: `Level ${level}: ${result.error}`, out };
    if (!result?.output) return { error: `Level ${level} produced no archive.`, out };
  }
  const effect = effectName();
  const name = levelManifestName(job, effect);
  const manifestPath = outputPath(name);
  const manifest = levelManifest({ effect, source: job.file, levelInput: job.levelInput, manifestPath,
    levels: out.map(({ level, output }) => ({ level, output })) });
  await save(name, new TextEncoder().encode(JSON.stringify(manifest, null, 2) + '\n'));
  return { output: manifestPath, out };
}
