export const tile = 12;
export const ground = [132, 132, 132, 132, 132, 132, 132, 132, 132, 132, 132, 132, 132, 126, 120, 114, 114, 114, 114, 114, 114, 120, 126, 132, 132, 132, 138, 138, 138, 138];
export const distances = [0];

for (let index = 1; index < ground.length; index++) {
  const rise = (ground[index] - ground[index - 1]) / tile;
  distances.push(distances[index - 1] + Math.hypot(1, rise));
}

export const defaultOrigin = 9;

export function tileAt(fraction) {
  return Math.max(0, Math.min(ground.length - 1, Math.floor(fraction * ground.length)));
}

export function pulseDuration(pulse, origin) {
  const distance = Math.max(distances[origin], distances.at(-1) - distances[origin]);
  return distance / pulse.speed + pulse.duration / 1000;
}

function rect(context, color, x, y, width, height) {
  context.fillStyle = color;
  context.fillRect(x, y, width, height);
}

function paintBackground(context) {
  const sky = context.createLinearGradient(0, 0, 0, 170);
  sky.addColorStop(0, '#101226');
  sky.addColorStop(1, '#24223c');
  rect(context, sky, 0, 0, 360, 200);

  const halo = context.createRadialGradient(246, 61, 0, 246, 61, 82);
  halo.addColorStop(0, '#6150a553');
  halo.addColorStop(1, '#6150a500');
  rect(context, halo, 0, 0, 360, 138);

  for (let index = 0; index < 38; index++) {
    const x = (index * 97 + 23) % 349;
    const y = (index * index * 19 + 11) % 106 + 13;
    rect(context, index % 7 === 0 ? '#8485ad' : '#484966', x, y, 1, 1);
  }

  const moon = ['   ####   ', ' ######## ', ' ######## ', '##########', '##########', '##########', '##########', ' ######## ', ' ######## ', '   ####   '];
  moon.forEach((row, y) => [...row].forEach((pixel, x) => {
    if (pixel === '#') rect(context, y > 5 ? '#b19ad1' : '#d1bee9', 231 + x * 3, 33 + y * 3, 3, 3);
  }));
  rect(context, '#bca7d8', 237, 46, 9, 3);
  rect(context, '#9f8cbd', 249, 55, 9, 3);

  for (let index = 0; index < 30; index++) {
    const x = index * 13 - 3;
    const height = 12 + (index * 29) % 32;
    rect(context, '#1a1b31', x, 133 - height, 10, height + 11);
    if (index % 3 === 0) rect(context, '#3d3557', x + 3, 139 - height, 1, 2);
  }

  for (let index = 0; index < 13; index++) {
    const x = index * 31 - 4;
    const height = 11 + (index * index * 7) % 25;
    rect(context, '#141628', x, 142 - height, 22, height + 14);
    rect(context, '#1d2038', x + 2, 141 - height, 18, 2);
  }

  rect(context, '#16182d', 294, 58, 4, 79);
  rect(context, '#16182d', 324, 58, 4, 79);
  rect(context, '#222542', 290, 58, 43, 3);
  rect(context, '#222542', 295, 77, 32, 2);
  rect(context, '#8771b6', 299, 61, 2, 2);
  for (let index = 0; index < 24; index += 3) {
    rect(context, '#20223c', 299 + index, 62 + Math.floor(index / 2), 4, 2);
  }
}

function paintGround(context) {
  ground.forEach((height, index) => {
    const x = index * tile;
    rect(context, '#101222', x, height, tile, 200 - height);
    rect(context, '#242740', x, height, tile, 4);
    rect(context, '#383957', x, height, tile, 1);
    rect(context, '#171a30', x + 1, height + 6, tile - 2, 9);
    rect(context, '#20213a', x + 3, height + 6, 5, 1);
    rect(context, '#191b30', x, height + 17, tile, 1);
    rect(context, '#191b30', x + (index % 3) * 3, height + 24, 4, 2);
    if (index % 5 === 2) rect(context, '#4c4569', x + 3, height + 2, 5, 1);
  });
}

function paintActor(context, origin, time) {
  const x = origin * tile + 4;
  const y = ground[origin];
  const striking = time > 0 && time < 0.16;
  rect(context, '#0a0c18', x - 7, y + 1, 17, 2);
  rect(context, '#242333', x - 3, y - 23, 8, 6);
  rect(context, '#b7a9d2', x - 2, y - 24, 7, 4);
  rect(context, '#e5d4ef', x - 2, y - 24, 6, 1);
  rect(context, '#8784b8', x + 2, y - 20, 3, 3);
  rect(context, '#5a4c88', x - 4, y - 17, 9, 10);
  rect(context, '#8875bc', x - 3, y - 17, 7, 2);
  rect(context, '#473d77', x - 4, y - 8, 11, 2);
  rect(context, '#423864', x - 4, y - 6, 3, 6);
  rect(context, '#6d5b98', x + 2, y - 6, 3, 6);
  rect(context, '#9b6dbb', x - 8, y - 15, 5, 2);
  if (striking) {
    for (let index = 0; index < 11; index++) {
      rect(context, '#eee3ff', x + 4 + index, y - 9 + Math.floor(index * 0.78), 2, 1);
    }
  } else {
    rect(context, '#d6caec', x + 6, y - 13, 2, 8);
    rect(context, '#b19bc6', x + 5, y - 13, 4, 1);
  }
}

export function drawTerrain(canvas, pulse, time, origin, { transparent = false, showActor = true } = {}) {
  const context = canvas.getContext('2d');
  context.setTransform(canvas.width / 360, 0, 0, canvas.height / 200, 0, 0);
  if (transparent) context.clearRect(0, 0, 360, 200);
  else {
    paintBackground(context);
    paintGround(context);
  }

  if (pulse && time > 0) {
    const radius = time * pulse.speed;
    const fadeTiles = pulse.speed * pulse.duration / 1000;
    context.save();
    ground.forEach((height, index) => {
      const ageTiles = radius - Math.abs(distances[index] - distances[origin]);
      if (ageTiles < 0 || ageTiles >= fadeTiles) return;

      const x = index * tile;
      const life = 1 - ageTiles / fadeTiles;
      const leadingEdge = Math.max(0, 1 - ageTiles / pulse.width);
      const brightness = life * (0.3 + leadingEdge * 0.7);
      context.globalAlpha = brightness * 0.26;
      rect(context, pulse.color, x, height, tile, 13);
      context.globalAlpha = brightness;
      rect(context, pulse.color, x, height - 1, tile, 2);
      context.globalAlpha = brightness * 0.8;
      rect(context, '#fff1ff', x + 1, height - 1, tile - 3, 1);

      for (let indexParticle = 0; indexParticle < 5; indexParticle++) {
        const offset = (index * 7 + indexParticle * 5) % tile;
        const lift = (9 + indexParticle * 3) * (1 - life);
        context.globalAlpha = brightness * (0.9 - indexParticle * 0.12);
        rect(context, pulse.color, x + offset, height - 2 - Math.floor(lift), 1 + indexParticle % 2, 1);
      }
    });
    context.restore();
  }

  if (transparent) return;
  const impactX = origin * tile + 6;
  const impactY = ground[origin] + 6;
  rect(context, pulse?.color ?? '#a78bfa', impactX - 1, impactY, 3, 1);
  rect(context, pulse?.color ?? '#a78bfa', impactX, impactY - 1, 1, 3);
  if (showActor) paintActor(context, origin, time);
}
