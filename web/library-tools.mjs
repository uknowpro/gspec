export function templateFacets(name, entry, groups) {
  const roles = Object.keys(groups).filter((group) => groups[group][1].includes(name));
  const words = [name, entry.scene, entry.title, ...roles].filter(Boolean).join(' ').toLowerCase();
  const facet = (tests) => tests.filter(([, pattern]) => pattern.test(words)).map(([value]) => value);
  return {
    genre: facet([['action', /skills|sword|katana|fire|combat|frost/], ['shooter', /projectile|shooter|ricochet|ballistic|drone/],
      ['platform', /platform|walkway|courier|patrol/], ['puzzle', /puzzle|board|relay/], ['strategy', /strategy|formation|control|tower/],
      ['environment', /weather|environment|ambience|window|snow/]]),
    range: roles.includes('area') || roles.includes('breath') ? 'area' : roles.includes('projectile') ? 'ranged' :
      /combat|blade|katana|slash|counter|scabbard/.test(words) ? 'melee' : /environment|weather|ambience/.test(words) ? 'scene' : 'local',
    view: /top|puzzle|board|strategy/.test(words) ? 'top' : 'side',
    engine: /projected|depth-stage|refracted|materials|distortion/.test(words) ? 'compositing' : /game.?kit|walkway|contacts_pack/.test(words) ? 'physics' : 'baked',
  };
}

export function matchesTemplate(name, entry, groups, filters, source) {
  const { genre, range, view, engine } = templateFacets(name, entry, groups);
  const sound = source == null ? undefined : /\b(?:audio\s+(?:"[^"]+"|\w+)\s*\{|audio\s*=\s*(?!none\b)\w|sound\s+"|include\s+")/i.test(source);
  return (!filters.genre || genre.includes(filters.genre)) && (!filters.range || range === filters.range) &&
    (!filters.view || view === filters.view) && (!filters.engine || engine === filters.engine) &&
    (!filters.audio || sound !== undefined && (filters.audio === 'yes') === sound);
}

const documentKey = /^(?:file:|sample:\/?)?[\w.-]+(?:\/[\w.-]+)*\.gspec$/i;
const safeKey = (key) => typeof key === 'string' && documentKey.test(key) &&
  !/(?:^|\/)\.{1,2}(?:\/|$)/.test(key.replace(/^(?:file:|sample:\/?)/, ''));
const outputFields = ['width', 'height', 'fps', 'pivotX', 'pivotY'];

function readOutputProfiles(profiles) {
  const valid = {};
  for (const [key, modes] of Object.entries(profiles ?? {}).filter(([name]) => safeKey(name)).slice(-16)) {
    valid[key] = {};
    for (const mode of ['preview', 'game']) {
      if (!modes?.[mode]) continue;
      const profile = {};
      for (const name of outputFields) {
        const value = modes[mode][name];
        const number = Number(value);
        if (name.startsWith('pivot') && value === '' || /^-?\d+$/.test(String(value)) && Number.isInteger(number) &&
          (name.startsWith('pivot') ? Math.abs(number) <= 4096 : number >= 1 && number <= (name === 'fps' ? 120 : 2048))) {
          profile[name] = String(value);
        }
      }
      valid[key][mode] = profile;
    }
  }
  return valid;
}

export function workspaceProfile(workspace = {}, panels = {}) {
  const recent = Object.keys(workspace.documents ?? {}).filter(safeKey).slice(-16);
  return { kind: 'gspec-workspace', version: 1, recent, ...(safeKey(workspace.last) && { last: workspace.last }),
    outputSizes: readOutputProfiles(workspace.outputSizes),
    appearance: ['system', 'light', 'dark', 'contrast'].includes(panels.appearance) ? panels.appearance : 'system' };
}

export function applyWorkspaceProfile(workspace, file) {
  if (file?.version !== 1 || file.kind !== 'gspec-workspace' || !Array.isArray(file.recent) || file.recent.length > 16 ||
    file.recent.some((name) => !safeKey(name)) || file.last && !safeKey(file.last)) throw new TypeError('Expected a GSpec workspace profile.');
  workspace.documents ??= {};
  for (const name of file.recent) if (!Object.hasOwn(workspace.documents, name)) workspace.documents[name] = {};
  workspace.outputSizes = { ...workspace.outputSizes, ...readOutputProfiles(file.outputSizes) };
  if (file.last) workspace.last = file.last;
  return { recent: file.recent, appearance: workspaceProfile({}, { appearance: file.appearance }).appearance };
}
