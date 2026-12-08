import { componentImports } from '../runtime/components.mjs';
import { isPackDocument, packDependencies, packPNGReferences } from '../runtime/pack.mjs';
import { readSpecCommands } from '../runtime/spec.mjs';
import { buildFingerprint } from './export-assets.mjs';
import { packMedia } from './pack-preview.mjs';

const utf8 = new TextEncoder();
const validPath = (value) => value.split('/').every((part) => part && part !== '.' && part !== '..' && !/[\\:\x00-\x1f]/.test(part));
const textFile = (name, value) => ({ name, bytes: utf8.encode(value) });

export function buildTrace(source, document, pack, read, settings, metadata = {}) {
  const path = document.replace(/^(?:sample|file):\/?/, '');
  if (!validPath(path)) throw new RangeError('Use a project-relative build source.');
  const sources = new Map([[path, source]]);
  if (isPackDocument(source)) {
    packDependencies(source, (path) => {
      const text = read(path);
      if (text === undefined) throw new Error('Missing build source: ' + path);
      sources.set(path, text);
      return text;
    });
  } else {
    function visit(text) {
      for (const component of componentImports(text)) {
        if (sources.has(component.path)) continue;
        const linked = read(component.path);
        if (linked === undefined) throw new Error('Missing build source: ' + component.path);
        sources.set(component.path, linked);
        visit(linked);
      }
    }
    visit(source);
  }
  const assets = pack?.assets.values() ?? (metadata.effect ? [{ effect: metadata.effect }] : []);
  const links = packMedia(assets);
  const media = [...links.audio, ...links.sprites].filter((name) => !name.startsWith('pack-sprites/'));
  if (pack) media.push(...packPNGReferences(pack));
  const attribution = [...pack?.assetMetadata ?? []].flatMap(([asset, { license, origin }]) => license || origin ? [{ asset, license, origin }] : []);
  let authoring;
  if (metadata.effect?.demoScenes?.length) {
    const { name, commands } = readSpecCommands(source);
    authoring = {
      effect: { name, commands: commands.filter((command) => !['scene', 'cast'].includes(command.name))
        .map((command) => [command.name, ...command.assignments.map(({ word }) => word)]) },
      cast: metadata.effect.demoScenes.map(({ line, cast, ...scene }) => ({
        ...scene, cast: cast.map(({ line, ...member }) => member),
      })),
    };
  }
  return { version: 1, source: path, preset: settings.preset || undefined, profile: metadata.profile,
    ...(attribution.length && { attribution }),
    ...(authoring && { authoring }), options: metadata.options, sources, media: [...new Set(media)].sort() };
}

export async function buildGuide(trace, snapshot, readMedia) {
  if (!trace) return [];
  const sourceList = [...trace.sources.keys()];
  const files = [];
  let digests;
  if (trace.authoring) {
    const [effect, cast] = await Promise.all([
      buildFingerprint(trace.authoring.effect, sourceList.filter((path) => path !== trace.source)
        .map((path) => textFile(path, trace.sources.get(path)))),
      buildFingerprint(trace.authoring.cast, []),
    ]);
    digests = { effect, cast };
  }
  if (snapshot) {
    for (const [path, source] of trace.sources) files.push(textFile('source/' + path, source));
    for (const path of trace.media) {
      if (!validPath(path)) throw new RangeError('Unsafe embedded media path: ' + path);
      files.push({ name: 'source/' + path, bytes: await readMedia(path) });
    }
    files.push(textFile('GSpec-Import.md', '# GSpec archive\n\nOpen ' + trace.source + ' from the source folder to edit the build inputs.\n\n' +
      'Use the exported PNG and WAV files directly, or load the matching JSON descriptor for frames, markers, and engine settings.\n'));
  }
  const provenance = { version: trace.version, source: trace.source, preset: trace.preset, profile: trace.profile,
    options: trace.options, attribution: trace.attribution, dependencies: sourceList.filter((path) => path !== trace.source),
    media: trace.media, ...(digests && { digests }),
    ...(snapshot && { sourceFiles: [...sourceList, ...trace.media].map((path) => 'source/' + path) }) };
  files.push(textFile('gspec-provenance.json', JSON.stringify(provenance, null, 2)));
  return files;
}

export function outputNameInFolder(filename, directory, packName) {
  if (directory === 'pack') directory = packName.toLowerCase();
  if (!directory) return filename;
  if (!/^[a-z][a-z0-9_-]{0,63}(?:\/[a-z][a-z0-9_-]{0,63})*$/i.test(directory)) throw new RangeError('Use a relative output folder.');
  return directory + '/' + filename;
}
