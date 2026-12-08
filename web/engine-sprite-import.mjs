export const isEngineSprite = (name) => /\.(tres|yy)$/i.test(name);

function parseRelaxedJSON(source) {
  return JSON.parse(source.replace(/"(?:[^"\\]|\\.)*"|,\s*(?=[}\]])/g, (token) => token.startsWith('"') ? token : ''));
}

const quoted = /^"(?:[^"\\]|\\.)*"$/;
const attributes = /(\w+)=("(?:[^"\\]|\\.)*"|[^\s]+)/g;

function godotAnimationArray(body) {
  const property = /^[ \t]*animations[ \t]*=[ \t]*(?:Array\[Dictionary\]\s*\(\s*)?/m.exec(body);
  if (!property) throw new Error('Expected a Godot animations array.');
  const source = body.slice(property.index + property[0].length).trimStart();
  if (!source.startsWith('[')) throw new Error('Expected a Godot animations array.');
  let depth = 0;
  for (const match of source.matchAll(/"(?:[^"\\]|\\.)*"|[[\]]/g)) {
    if (match[0] === '[') depth++;
    if (match[0] === ']' && --depth === 0) return source.slice(0, match.index + 1);
  }
  throw new Error('Unclosed Godot animations array.');
}

function configuration(line) {
  return Object.fromEntries([...line.matchAll(attributes)].map(([, key, raw]) => [key, quoted.test(raw) ? JSON.parse(raw) : raw]));
}

function godotReference(value) {
  const match = /^(ExtResource|SubResource)\s*\(\s*("(?:[^"\\]|\\.)*")\s*\)$/.exec(value);
  if (!match) throw new Error('Unsupported Godot texture reference.');
  return { type: match[1], id: JSON.parse(match[2]) };
}

function godotRectangle(value) {
  const match = /^Rect2\s*\((.+)\)$/.exec(value);
  const raw = match?.[1].split(',').map((part) => part.trim()) ?? [];
  const result = raw.map(Number);
  if (result.length !== 4 || raw.some((part) => !part) || !result.every(Number.isFinite)) throw new Error('Invalid Godot AtlasTexture rectangle.');
  return result;
}

function godotDescriptor(input) {
  const source = input.replace(/^\uFEFF/, '').trim();
  const sections = [...source.matchAll(/^[ \t]*\[(\w+)([^\]\r\n]*)\][ \t]*\r?$/gm)];
  const [header] = sections;
  if (header?.[1] !== 'gd_resource' || configuration(header[2]).type !== 'SpriteFrames' || configuration(header[2]).format !== '3') {
    throw new Error('Expected a Godot 4 SpriteFrames .tres resource.');
  }
  const textures = new Map();
  const regions = new Map();
  let animations;
  sections.slice(1).forEach((section, index) => {
    const [, type, encoded] = section;
    const fields = configuration(encoded);
    const body = source.slice(section.index + section[0].length, sections[index + 2]?.index ?? source.length);
    if (type === 'ext_resource' || type === 'sub_resource') {
      const table = type === 'ext_resource' ? textures : regions;
      if (!fields.id || table.has(fields.id)) throw new Error('Godot resource IDs must be unique.');
      table.set(fields.id, { ...fields, body });
    }
    if (type === 'resource') {
      if (animations) throw new Error('Expected one Godot animations array.');
      const untyped = godotAnimationArray(body);
      const converted = untyped.replace(/&?"(?:[^"\\]|\\.)*"|(?:ExtResource|SubResource)\s*\(\s*"(?:[^"\\]|\\.)*"\s*\)/g, (token) =>
        token.startsWith('"') ? token : token.startsWith('&') ? token.slice(1) : JSON.stringify(godotReference(token)));
      animations = parseRelaxedJSON(converted);
    }
  });
  if (!Array.isArray(animations) || !animations.length || animations.some((animation) => {
    const { name, frames, speed, loop, loop_mode } = animation ?? {};
    return (
    typeof name !== 'string' || !name.trim() || name.length > 256 || !Array.isArray(frames) || !frames.length
      || !Number.isFinite(speed) || speed <= 0 || (loop !== undefined && typeof loop !== 'boolean')
      || (loop_mode !== undefined && ![0, 1, 2].includes(loop_mode)));
  })
    || new Set(animations.map(({ name }) => name)).size !== animations.length) {
    throw new Error('Invalid Godot SpriteFrames animations.');
  }
  return {
    states: animations.map(({ name }) => name),
    select(state) {
      const animation = animations.find(({ name }) => name === (state ?? animations[0].name));
      if (!animation) throw new Error('Unknown Godot animation: ' + state);
      const notes = new Set();
      const frames = animation.frames.map((frame, index) => {
        const { duration, texture } = frame ?? {};
        if (!Number.isFinite(duration) || duration <= 0) throw new Error('Invalid Godot relative frame duration.');
        let external;
        let rectangle;
        let margin;
        if (texture?.type === 'ExtResource') {
          external = texture.id;
        } else if (texture?.type === 'SubResource') {
          const region = regions.get(texture.id);
          if (!region) throw new Error('Missing Godot subresource: ' + texture.id);
          if (region.type !== 'AtlasTexture') throw new Error('Unsupported Godot texture type: ' + region.type);
          const props = Object.fromEntries([...region.body.matchAll(/^\s*(atlas|region|margin)\s*=\s*([^\r\n]+)/gm)].map(([, key, value]) => [key, value.trim()]));
          const reference = godotReference(props.atlas ?? '');
          if (reference.type !== 'ExtResource') throw new Error('Expected an external PNG atlas for Godot AtlasTexture.');
          external = reference.id;
          rectangle = props.region ? godotRectangle(props.region) : undefined;
          margin = props.margin ? godotRectangle(props.margin) : undefined;
          if (margin?.some(Boolean)) notes.add('AtlasTexture margins are represented as a pivot offset.');
        } else {
          throw new Error('Unsupported Godot frame texture.');
        }
        const image = textures.get(external);
        if (!image) throw new Error('Missing Godot external resource: ' + external);
        if (image.type !== 'Texture2D' || !/^res:\/\/(?:[^/\\:]+\/)*[^/\\:]+\.png$/i.test(image.path ?? '')
          || image.path.slice(6).split('/').some((part) => part === '.' || part === '..')) {
          throw new Error('Unsupported Godot texture resource: ' + (image.path ?? image.type));
        }
        return { file: image.path.split('/').at(-1), source: image.path, rectangle, margin, id: 'godot-frame-' + (index + 1),
          duration: 1000 * duration / animation.speed };
      });
      const byName = new Map();
      for (const { file, source } of frames) {
        if (byName.has(file) && byName.get(file) !== source) throw new Error('Godot textures share a PNG name: ' + file);
        byName.set(file, source);
      }
      const playback = animation.loop_mode === 2 ? 'pingpong' : animation.loop_mode === 1 || animation.loop_mode === undefined && animation.loop ? 'loop' : 'hold';
      return { frames, animation: animation.name, playback, notes: [...notes] };
    },
  };
}

function gameMakerDescriptor(source, roomFps) {
  const sprite = parseRelaxedJSON(source.replace(/^\uFEFF/, ''));
  const { sequence, frames, resourceType } = sprite ?? {};
  if (resourceType !== 'GMSprite' || !Array.isArray(frames) || !frames.length || !sequence) throw new Error('Expected a GameMaker sprite .yy resource.');
  if (sprite.type !== undefined && sprite.type !== 0) throw new Error('Unsupported GameMaker sprite type. Export a raster PNG sequence for a rig or vector sprite.');
  const identifiers = frames.map((frame) => frame?.name ?? frame?.['%Name']);
  if (identifiers.some((id) => typeof id !== 'string' || !/^[a-z0-9_-]{1,96}$/i.test(id))
    || new Set(identifiers).size !== identifiers.length) throw new Error('GameMaker frame IDs must be unique file names.');
  const { playback, playbackSpeed, playbackSpeedType, xorigin, yorigin } = sequence;
  if (!Number.isFinite(playbackSpeed) || playbackSpeed <= 0 || ![0, 1].includes(playbackSpeedType)
    || ![xorigin, yorigin].every(Number.isFinite)) throw new Error('Invalid GameMaker sprite timing or origin.');
  const rate = playbackSpeed * (playbackSpeedType === 1 ? roomFps : 1);
  if (!Number.isFinite(rate) || rate <= 0) throw new Error('Enter the GameMaker room FPS for game-frame timing.');
  if (sequence.tracks !== undefined && !Array.isArray(sequence.tracks)) throw new Error('Invalid GameMaker sprite tracks.');
  const track = sequence.tracks?.find((item) => item?.resourceType === 'GMSpriteFramesTrack');
  const keys = track?.keyframes?.Keyframes?.filter((key) => !key.Disabled && !key.IsCreationKey);
  const ids = new Set(identifiers);
  const ordered = keys?.length ? [...keys].sort((left, right) => left.Key - right.Key).map((key, index, all) => {
    const id = key.Channels?.['0']?.Id?.name;
    const next = all[index + 1]?.Key ?? sequence.length;
    const length = key.Stretch ? next - key.Key : key.Length;
    if (!ids.has(id) || ![key.Key, length].every(Number.isFinite) || !(length > 0)
      || (index === 0 && Math.abs(key.Key) > 0.000001) || (next !== undefined && Math.abs(key.Key + length - next) > 0.000001)) {
      throw new Error('Unsupported GameMaker frame track: missing frame, gap, overlap or invalid key.');
    }
    return { id, length };
  }) : identifiers.map((id) => ({ id, length: 1 }));
  const notes = [];
  if (sequence.events?.Keyframes?.length || sequence.moments?.Keyframes?.length
    || sequence.tracks?.some((item) => item !== track) || track?.tracks?.length || track?.modifiers?.length) {
    notes.push('Extra GameMaker tracks, events and modifiers were omitted from the raster sprite.');
  }
  return {
    states: [],
    select: () => ({ frames: ordered.map(({ id, length }, index) => ({ id: 'gm-' + id + '-' + index, file: id + '.png',
      pivot: [xorigin, yorigin], duration: 1000 * length / rate })), playback: ['hold', 'loop', 'pingpong'][playback] ?? 'loop', notes }),
  };
}

export function engineSpriteDescriptor(file, source, roomFps = 24) {
  const godot = /\.tres$/i.test(file);
  const { states, select } = godot ? godotDescriptor(source) : gameMakerDescriptor(source, roomFps);
  return {
    states,
    plan(state) {
      const { frames, playback, notes, animation } = select(state);
      const files = [...new Set(frames.map((frame) => frame.file))];
      return {
        files,
        origin: { format: godot ? 'Godot' : 'GameMaker', file, animation, notes },
        clip(name, pages) {
          const mapped = frames.map(({ id, file: frameFile, rectangle, margin, pivot, duration }) => {
            const page = files.indexOf(frameFile);
            const { width: fullWidth, height: fullHeight } = pages[page];
            const [x, y, w, h] = rectangle ?? [0, 0, fullWidth, fullHeight];
            const width = w || fullWidth;
            const height = h || fullHeight;
            if (!pivot && margin) pivot = [(width + margin[2]) / 2 - margin[0], (height + margin[3]) / 2 - margin[1]];
            return { id, page, x, y, width, height, pivot, duration };
          });
          return { version: 1, name, pages, frames: mapped, playback };
        },
      };
    },
  };
}
