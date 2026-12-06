import { serializeRuntime } from './runtime.mjs';

export function serializeRuntimePack(pack, makePayload = ({ effect }) => serializeRuntime(effect)) {
  return {
    version: 1, kind: 'gspec-pack', name: pack.name, inputs: pack.inputs, buses: pack.buses,
    assets: Object.fromEntries([...pack.assets].filter(([, { effect }]) => effect?.timeline)
      .map(([name, asset]) => [name, { kind: asset.kind, payload: makePayload(asset) }])),
    sequences: Object.fromEntries(pack.sequences),
    ...(pack.sequences.size && [...pack.sequences.values()].some(({ room }) => room) &&
      { tilesets: Object.fromEntries([...pack.tilesets].filter(([name]) => [...pack.sequences.values()].some(({ room }) => room?.tileset === name))) }),
    pools: Object.fromEntries(pack.pools),
    presets: Object.fromEntries([...pack.presets].map(([name, preset]) => [name, { ...preset, overrides: Object.fromEntries(preset.overrides) }])),
    ...(pack.assetMetadata?.size && { assetMetadata: Object.fromEntries(pack.assetMetadata) }),
  };
}

export function readRuntimePack(payload) {
  if (payload?.kind !== 'gspec-pack' || payload.version !== 1 || !payload.assets || !payload.sequences) {
    throw new TypeError('Unsupported GSpec pack payload.');
  }
  return {
    ...payload,
    assets: new Map(Object.entries(payload.assets).map(([name, { kind, payload }]) => [name, { name, kind, effect: payload }])),
    sequences: new Map(Object.entries(payload.sequences)),
    tilesets: new Map(Object.entries(payload.tilesets ?? {})),
    pools: new Map(Object.entries(payload.pools ?? {})),
    assetMetadata: new Map(Object.entries(payload.assetMetadata ?? {})),
    presets: new Map(Object.entries(payload.presets ?? {}).map(([name, settings]) => [name,
      { ...settings, overrides: new Map(Object.entries(settings.overrides ?? {})) }])),
  };
}
