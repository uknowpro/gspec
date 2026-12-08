import { sceneFromGameEvent } from '../runtime/game-event.mjs';

const point = (x, y) => ({ x, y });
const normalUp = { x: 0, y: -1 };
const track = (rows) => rows.map(([at, x, y, depth = 0, height = 0, angle = 0]) => ({ at, x, y, depth, height, angle }));
const positions = (rows) => rows.map(([id, x, y]) => ({ id, x, y }));
const viewport = { width: 360, height: 200, origin: point(85, 118), impact: point(216, 107), target: point(216, 107), entities: [] };
const arena = { ...viewport, scene: 'range' };

const scenes = {
  shooter: () => ({
    scene: { ...arena, scene: 'range-top' },
    event: {
      entities: positions([['left_gate', 171, 82], ['sensor', 213, 72], ['boss', 287, 105], ['last_target', 274, 145]]),
      anchors: { lane_left: point(39, 130), lane_right: point(320, 130), beam_left: point(40, 88), beam_right: point(321, 88) },
      projection: { mode: 'parallel', yaw: 22, depthSlope: 0.16 },
      spaceTracks: {
        enemy: track([[395, 294, 90, 25, 12], [805, 203, 125, 7, 5, 149], [1400, 86, 146, -9, 0, 271]]),
        hazard: track([[420, 295, 70, 23, 31], [980, 174, 60, 13, 7, 78], [1770, 50, 73, -19, 0, 236]]),
      },
      attack: { release: 560, recovery: 1440, end: 1870, contacts: [
        { at: 732, outcome: 'miss', point: point(174, 68), normal: normalUp, target: 'miss' },
        { at: 1020, outcome: 'block', point: point(252, 114), normal: { x: -1, y: 0 }, speed: 220, target: 'shield' },
      ] },
    },
  }),
  fighter: () => ({
    scene: { ...arena, origin: point(137, 113), impact: point(198, 116) },
    event: { attack: { release: 310, recovery: 1710, end: 2030, contacts: [
      { at: 420, outcome: 'hit', target: 'light', speed: 65, area: 58, point: point(174, 106) },
      { at: 760, outcome: 'hit', target: 'heavy', speed: 245, area: 350, point: point(180, 111) },
      { at: 1110, outcome: 'block', target: 'guard', speed: 180, area: 117, point: point(183, 102) },
      { at: 1450, outcome: 'parry', target: 'counter', speed: 188, area: 255, point: point(166, 100) },
    ] } },
  }),
  action_rpg: () => ({
    scene: { ...arena, scene: 'range-top', origin: point(105, 106), impact: point(228, 123) },
    event: {
      worldBounds: { x: 0, y: 0, width: 490, height: 220 },
      entities: positions([['sentry', 150, 95], ['left_pool', 186, 103], ['chamber', 278, 128], ['offscreen', 388, 121]]),
      projection: { mode: 'perspective', focalLength: 290, yaw: 39, depthSlope: 0.38 },
      spaceTracks: { falling: track([[910, 205, 107, 49, 84, 15], [1160, 218, 119, 30, 47, 52], [1440, 228, 123, 4, 0, 95]]) },
    },
  }),
  platformer: (inputs) => ({
    scene: { ...arena, scene: 'camera-stage', origin: point(68, 117) },
    event: {
      material: { dry: 'dirt', wet: 'water', steel: 'metal' }[inputs.ground_case] ?? 'dirt',
      projection: { mode: 'parallel', depthSlope: 0.02 },
      spaceTracks: { runner: track([[180, 97, 116, 0, 0], [430, 143, 89, 0, 22], [1080, 218, 82, 2, 15], [1750, 261, 129, 4, 0]]) },
      spatialContacts: [
        { at: 430, track: 'runner', kind: 'impact', point: point(143, 89), normal: { x: -1, y: 0, z: 0 } },
        { at: 1080, track: 'runner', kind: 'bounce', point: point(218, 82), normal: { x: 0, y: -0.7, z: 0.7 } },
        { at: 1750, track: 'runner', kind: 'settle', point: point(261, 129), normal: { x: 0, y: 0, z: 1 } },
      ],
    },
  }),
  stealth: () => ({
    scene: { ...arena, scene: 'woodland', origin: point(103, 121), impact: point(195, 120), listener: point(131, 119) },
    event: { fieldSignals: [
      { name: 'enter_lamp', at: 240 }, { name: 'leave_lamp', at: 985 }, { name: 'raise_alert', at: 1620 },
    ] },
  }),
  roguelike: () => ({ scene: { ...arena, scene: 'range-top' } }),
  defense: () => ({
    scene: { ...arena, scene: 'range-top', origin: point(119, 140) },
    event: {
      anchors: { tower_north: point(103, 48), tower_south: point(119, 144), tower_east: point(281, 66), target: point(244, 101) },
      fieldSignals: [[420, 517, 624], [1080, 1150, 1280], [1690, 1725, 1710]].flatMap((times) =>
        ['north_fire', 'south_fire', 'east_fire'].map((name, index) => ({ name, at: times[index] }))),
    },
  }),
  rhythm: () => ({ scene: { ...arena, scene: 'camera-stage', impact: point(207, 95) } }),
  puzzle: () => ({
    scene: { ...arena, scene: 'genre-puzzle', origin: point(83, 119), impact: point(166.5, 125.5) },
    event: { board: { origin: point(124, 49), cellSize: 17, cell: [2, 4], winningLine: [[2, 4], [3, 4], [4, 4], [5, 4], [6, 4]] } },
  }),
  sports: (inputs, event) => {
    const effort = inputs.effort ?? 55;
    const direction = event.direction ?? inputs.aim ?? -14;
    const angle = direction * Math.PI / 180;
    const origin = point(145, 119);
    const distance = 54 + effort * 1.1;
    const path = (ratio) => point(origin.x + Math.cos(angle) * distance * ratio, origin.y + Math.sin(angle) * distance * ratio);
    const middle = path(0.58), landing = path(1);
    return {
      scene: { ...arena, scene: 'woodland', origin, impact: landing },
      event: {
        direction, projection: { mode: 'parallel', depthSlope: 0.15 },
        spaceTracks: { ball: track([[370, origin.x, origin.y, 0, 0], [830, middle.x, middle.y, 11, 8 + effort * 0.2, 170],
          [1340, landing.x, landing.y, 3, 0, 315]]) },
        spatialContacts: [{ at: 1340, track: 'ball', kind: 'settle', point: landing, normal: { x: 0, y: 0, z: 1 } }],
      },
    };
  },
  life_exploration: () => ({ scene: { ...arena, scene: 'woodland', origin: point(116, 120), impact: point(192, 119) } }),
};

export function genreFixture(pack, asset, inputs = {}, settings = {}) {
  if (pack !== 'genre_field_guide' || !Object.hasOwn(scenes, asset)) return undefined;
  const fixture = scenes[asset](inputs, settings.event ?? {});
  return sceneFromGameEvent({ ...fixture.event, ...settings.event }, { ...fixture.scene, ...settings.sceneOverride });
}
