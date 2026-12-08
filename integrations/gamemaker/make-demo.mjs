import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const [source, destination, audio, name] = process.argv.slice(2);
if (!source || !destination) throw new Error('Usage: node make-demo.mjs gspec.gamemaker.json new-directory [effect.ogg] [clip-name]');
const root = resolve(destination);
const archive = JSON.parse(await readFile(source, 'utf8'));
const clip = name ? archive.clips?.find((item) => item.name === name) : archive.clips?.[0];
const data = 'datafiles/gspec';
const safeFile = /^sprites\/(?:[a-z0-9_][\w.-]*\/)+[0-9]+\.png$/i;
if (archive.kind !== 'gspec-gamemaker' || archive.version !== 1 || !clip?.frames?.length ||
  clip.frames.some(({ file }) => !safeFile.test(file))) {
  throw new Error('Extract a GameMaker archive from gspec builds gamemaker and select an available clip.');
}
const markers = [...(clip.markers ?? [])].sort((a, b) => a.timeMs - b.timeMs);
const imageFiles = [...new Set(clip.frames.map(({ file }) => file))];
const includeFiles = ['gspec.gamemaker.json', ...imageFiles, ...(audio ? ['effect.ogg'] : [])];
const asset = (kind, name, version = '') => ({ ['$' + kind]: version, '%Name': name, name, resourceType: kind, resourceVersion: '2.0' });
const resource = (folder, name) => ({ name, path: `${folder}/${name}/${name}.yy` });
const folder = { name: 'GSpec', path: 'folders/GSpec.yy' };
const script = resource('scripts', 'gspec_import');
const demo = resource('objects', 'obj_gspec_demo');
const room = resource('rooms', 'rm_gspec_demo');
const instance = { name: 'inst_gspec_demo', path: room.path };
const project = 'GSpecDemo';
const json = (value) => JSON.stringify(value, null, 2) + '\n';
const importer = fileURLToPath(new URL('./gspec_import.gml', import.meta.url));
const files = new Map([
  [`${project}.yyp`, json({ ...asset('GMProject', project, 'v1'), defaultScriptType: 1, configs: { name: 'Default', children: [] },
    AudioGroups: [{ ...asset('GMAudioGroup', 'audiogroup_default', 'v1'), exportDir: '', targets: -1 }],
    Folders: [{ ...asset('GMFolder', folder.name), folderPath: folder.path }],
    IncludedFiles: includeFiles.map((name) => ({ ...asset('GMIncludedFile', basename(name)), CopyToMask: -1,
      filePath: dirname(data + '/' + name).replaceAll('\\', '/') })),
    RoomOrderNodes: [{ roomId: room }], resources: [script, demo, room].map((id) => ({ id })),
    TextureGroups: [{ ...asset('GMTextureGroup', 'Default', 'v1'), autocrop: true, border: 2, groupParent: null,
      isScaled: true, loadType: 'default', mipsToGenerate: 0, targets: -1 }], templateType: 'game' })],
  [script.path, json({ ...asset('GMScript', script.name, 'v1'), isCompatibility: false, isDnD: false, parent: folder })],
  [`scripts/${script.name}/${script.name}.gml`, await readFile(importer)],
  [demo.path, json({ ...asset('GMObject', demo.name), parent: folder, persistent: false, physicsObject: false, visible: true,
    solid: false, spriteId: null, spriteMaskId: null, parentObjectId: null, managed: true,
    eventList: [0, 12, 3, 8].map((eventType) => ({ '$GMEvent': 'v1', eventNum: 0, eventType, isDnD: false,
      collisionObjectId: null, resourceType: 'GMEvent', resourceVersion: '2.0' })) })],
  ['objects/obj_gspec_demo/Create_0.gml', `archive = gspec_load("gspec/");\nsound = ${audio ? 'audio_create_stream("gspec/effect.ogg")' : '-1'};\nplayer = gspec_player(archive.clips[0], sound);\nmark = "";\n`],
  ['objects/obj_gspec_demo/CleanUp_0.gml', 'gspec_cancel(player);\ngspec_unload(archive);\nif (sound != -1) audio_destroy_stream(sound);\n'],
  ['objects/obj_gspec_demo/Step_0.gml', 'if (keyboard_check_pressed(vk_space)) { gspec_cancel(player); player = gspec_player(archive.clips[0], sound); mark = ""; }\nif (keyboard_check_pressed(ord("C"))) gspec_cancel(player);\nif (keyboard_check_pressed(ord("1"))) gspec_rate(player, 0.5);\nif (keyboard_check_pressed(ord("2"))) gspec_rate(player, 2);\ngspec_step(player, delta_time, method(self, function (cue) { mark = cue.name + " @ " + string(cue.timeMs) + " ms"; }));\n'],
  ['objects/obj_gspec_demo/Draw_0.gml', 'draw_clear(make_color_rgb(20, 27, 42));\ngspec_draw(player.clip, player.elapsed, room_width / 2, room_height / 2);\ndraw_text(12, 12, "Space: replay  1/2: speed  C: cancel");\ndraw_text(12, 36, mark);\n'],
  [room.path, json({ ...asset('GMRoom', room.name, 'v1'), parent: folder, instanceCreationOrder: [instance],
    isDnd: false, inheritCode: false, inheritLayers: false, inheritCreationOrder: false,
    roomSettings: { inheritRoomSettings: false, Width: 720, Height: 440, persistent: false },
    viewSettings: { inheritViewSettings: false, enableViews: false, clearViewBackground: false, clearDisplayBuffer: true },
    layers: [{ ...asset('GMRInstanceLayer', 'Instances'), depth: 0, visible: true, hierarchyFrozen: false,
      inheritLayerDepth: false, inheritLayerSettings: false, inheritSubLayers: false, inheritVisibility: true, layers: [], gridX: 32, gridY: 32,
      instances: [{ ...asset('GMRInstance', instance.name, 'v1'), objectId: demo, x: 0, y: 0, colour: 4294967295, scaleX: 1, scaleY: 1,
        rotation: 0, imageIndex: 0, imageSpeed: 1, properties: [], hasCreationCode: false, isDnd: false,
        inheritCode: false, ignore: false, inheritedItemId: null, frozen: false }] }], views: [] })],
  [data + '/gspec.gamemaker.json', JSON.stringify({ version: 1, clips: [{ ...clip, markers }] })],
]);
await mkdir(root);
for (const [name, body] of files) {
  const path = join(root, name);
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, body);
}
for (const name of imageFiles) {
  const path = join(root, data, name);
  await mkdir(dirname(path), { recursive: true });
  await copyFile(join(dirname(source), name), path);
}
if (audio) await copyFile(audio, join(root, data, 'effect.ogg'));
console.log(join(root, project + '.yyp'));
