import { buildBackdrop } from './cinematic.mjs';
import { drawTerrain, ground, tile } from './terrain.mjs';

export const examples = {
  thunder_domain: { title: '천뢰 폭풍', description: '먹구름에 전하가 모이면 번개가 지형을 연달아 강타합니다.' },
  violet_rift: { title: '잔향의 균열', description: '칼날에 모인 힘을 발동해 바닥을 따라 빛의 균열을 냅니다.' },
  ground_impact: { title: '지형 충돌', description: '충돌점에서 양쪽으로 퍼지는 파동과 짧은 합성음을 조절합니다.' },
  arc_circuit: { title: '연쇄 전격', description: '범위 안의 대상을 순서대로 잇는 전격과 파편을 연출합니다.', scene: 'targets', poster: 727 },
  puzzle_chain: { title: '연쇄 점등', description: '퍼즐 조각이 차례로 점등되고 성공음이 같은 박자로 이어집니다.', scene: 'puzzle', poster: 775 },
  after_the_rain: { title: '비가 그친 뒤', description: '빗소리와 물결이 잦아들고 따뜻한 빛이 장면에 번집니다.', scene: 'weather', poster: 940 },
};

export function sampleScene(effect, origin) {
  const scene = examples[effect.name]?.scene ?? 'terrain';
  const entities = [4, 9, 17, 23, 27].map((index) => ({
    id: `target-${index}`, x: index * tile + 6, y: ground[index] - 12,
  }));
  return {
    scene, width: 360, height: 200, entities,
    origin: scene === 'puzzle' ? { x: 180 + (origin - 15) * tile, y: 102 }
      : { x: origin * tile + 6, y: ground[origin] - 2 },
    terrain: ground.map((y, index) => ({ x: index * tile + 6, y })),
  };
}

function rectangle(context, color, x, y, w, h) {
  context.fillStyle = color;
  context.fillRect(x, y, w, h);
}

function puzzleBoard(canvas, preview) {
  const context = canvas.getContext('2d');
  context.setTransform(canvas.width / 360, 0, 0, canvas.height / 200, 0, 0);
  const background = context.createLinearGradient(0, 0, 360, 200);
  background.addColorStop(0, '#111622');
  background.addColorStop(1, '#25203e');
  rectangle(context, background, 0, 0, 360, 200);
  for (let index = 0; index < 55; index++) {
    rectangle(context, index % 5 ? '#2d3041' : '#50496b', index * 37 % 360, index * 53 % 200, 1, 1);
  }
  rectangle(context, '#1f263c', 23, 62, 314, 80);
  rectangle(context, '#353c57', 23, 62, 314, 1);
  const colors = ['#619ece', '#8268b2', '#a279b6', '#67a1a1', '#747dcc'];
  colors.forEach((color, index) => {
    const x = preview.origin.x + (index - 2) * 52;
    context.beginPath();
    context.roundRect(x - 21, 79, 42, 46, 7);
    context.fillStyle = '#151d31';
    context.fill();
    context.strokeStyle = color;
    context.lineWidth = 1;
    context.stroke();
    context.beginPath();
    context.moveTo(x, 89);
    context.lineTo(x + 10, 102);
    context.lineTo(x, 115);
    context.lineTo(x - 10, 102);
    context.closePath();
    context.stroke();
    rectangle(context, color, x - 2, 100, 4, 4);
  });
}

let weatherBackdrop;

export function drawSampleScene(canvas, preview, origin, time) {
  if (preview.scene === 'puzzle') {
    puzzleBoard(canvas, preview);
    return;
  }
  const context = canvas.getContext('2d');
  if (preview.scene === 'weather') {
    if (!weatherBackdrop || canvas.width !== weatherBackdrop.width || canvas.height !== weatherBackdrop.height) {
      weatherBackdrop = buildBackdrop(canvas.width, canvas.height);
    }
    context.setTransform(canvas.width / 360, 0, 0, canvas.height / 200, 0, 0);
    context.drawImage(weatherBackdrop, 0, 0, 360, 200);
    const dusk = context.createLinearGradient(0, 0, 0, 200);
    dusk.addColorStop(0, '#122d48');
    dusk.addColorStop(1, '#3f4863');
    context.globalAlpha = 0.4 * Math.max(0.15, 1 - time / 4.4);
    rectangle(context, dusk, 0, 0, 360, 200);
    context.globalAlpha = 1;
    context.strokeStyle = '#7099af';
    context.lineWidth = 0.6;
    for (const [x, y, radius] of [[57, 140, 13], [154, 134, 18], [257, 121, 15], [306, 147, 12]]) {
      context.beginPath();
      context.ellipse(x, y, radius, 2, 0, 0, Math.PI * 2);
      context.stroke();
    }
    return;
  }
  drawTerrain(canvas, undefined, 0, origin);
  if (preview.scene !== 'targets') return;
  for (const entity of preview.entities) {
    rectangle(context, '#1b2241', entity.x - 5, entity.y - 6, 11, 18);
    rectangle(context, '#9987cc', entity.x - 4, entity.y - 5, 9, 9);
    rectangle(context, '#d6d3ec', entity.x - 2, entity.y - 2, 5, 2);
    rectangle(context, '#434572', entity.x - 5, entity.y + 7, 3, 5);
    rectangle(context, '#434572', entity.x + 2, entity.y + 7, 3, 5);
  }
}
