import { lightMaps, modulo, phaseAt } from '../runtime/environment.mjs';

const tau = Math.PI * 2;
const rgb = (value, alpha = 1) => 'rgba(' + value.join(',') + ',' + alpha + ')';
const surface = (width, height) => new OffscreenCanvas(width, height);
const hue = (value, amount) => value.map((channel) => Math.max(0, Math.min(255, channel + amount)));

function noise(seed, index) {
  const value = Math.imul(seed ^ (index + 251), 1597334677);
  return ((value ^ (value >>> 13)) >>> 0) / 4294967295;
}

function ellipse(context, x, y, width, height, fill) {
  context.fillStyle = fill;
  context.beginPath();
  context.ellipse(x, y, width, height, 0, 0, tau);
  context.fill();
}

function randomShapes(context, layer, seed, size) {
  const count = Math.ceil(layer.density * (layer.kind === 'stars' ? 85 : 17));
  for (let i = 0; i < count; i++) {
    const x = noise(seed, i * 5) * size, y = noise(seed, i * 5 + 1) * size;
    const scale = (1 - layer.distance * .65) * size / 128;
    const value = noise(seed, i * 5 + 2);
    const width = (layer.kind === 'stars' ? .4 + value * 1.2 : 9 + value * 21) * scale;
    const height = layer.kind === 'stars' ? width : width * (.15 + noise(seed, i * 5 + 3) * .24);
    const alpha = layer.kind === 'stars' ? .24 + value * .62 : .07 + value * .17;
    for (const position of [x - size, x, x + size]) {
      if (position + width < 0 || position - width > size) continue;
      if (layer.kind === 'stars') {
        ellipse(context, position, y, width, height, rgb(layer.color, alpha));
        if (value > .94) {
          context.fillStyle = rgb(layer.color, alpha * .7);
          context.fillRect(position - width * 3, y, width * 6, .55);
          context.fillRect(position, y - width * 2.5, .55, width * 5);
        }
      } else {
        context.save();
        context.translate(position, y);
        context.scale(1, height / width);
        const grad = context.createRadialGradient(0, 0, 0, 0, 0, width);
        grad.addColorStop(0, rgb(layer.color, alpha));
        grad.addColorStop(1, rgb(layer.color, 0));
        ellipse(context, 0, 0, width, width, grad);
        context.restore();
      }
    }
  }
}

function ridge(context, layer, seed, size) {
  const count = 1 + Math.round(layer.density * 5);
  const summit = (ratio) => {
    let value = size * (.48 + layer.distance * .23);
    for (let i = 1; i <= count; i++) {
      const p = ratio * tau * i + tau * noise(seed, i);
      value -= (Math.abs(Math.cos(p)) ** 2 - .37) * size * (.34 - layer.distance * .11) / (1.2 * i);
    }
    return value;
  };
  const gradient = context.createLinearGradient(0, size * .2, 0, size);
  gradient.addColorStop(0, rgb(hue(layer.color, 22)));
  gradient.addColorStop(1, rgb(hue(layer.color, -29)));
  context.fillStyle = gradient;
  context.beginPath();
  context.moveTo(0, size);
  for (let x = 0; x <= size; x++) context.lineTo(x, summit(x / size));
  context.lineTo(size, size);
  context.closePath();
  context.fill();
  context.strokeStyle = rgb(hue(layer.color, 39), .42);
  context.beginPath();
  for (let x = 0; x <= size; x++) context.lineTo(x, summit(x / size));
  context.stroke();
}

function layerImage(layer, seed, images) {
  const art = surface(layer.size, layer.size);
  const context = art.getContext('2d', { willReadFrequently: true });
  if (layer.kind === 'ridge') ridge(context, layer, seed, layer.size);
  else if (layer.kind === 'image') context.drawImage(images.image(layer.sprite).canvas, 0, 0, layer.size, layer.size);
  else randomShapes(context, layer, seed, layer.size);
  if (layer.repeat === 'tile' && layer.kind !== 'image') {
    const texture = context.getImageData(0, 0, layer.size, layer.size);
    const edge = Math.min(4, Math.ceil(layer.size * .04));
    for (let y = 0; y < layer.size; y++) for (let x = 0; x < edge; x++) {
      const weight = (1 - x / edge) * .5;
      const a = (y * layer.size + x) * 4;
      const b = (y * layer.size + layer.size - 1 - x) * 4;
      const alphaA = texture.data[a + 3], alphaB = texture.data[b + 3];
      const left = alphaA * (1 - weight) + alphaB * weight;
      const right = alphaB * (1 - weight) + alphaA * weight;
      for (let c = 0; c < 3; c++) {
        const from = texture.data[a + c] * alphaA, to = texture.data[b + c] * alphaB;
        if (left) texture.data[a + c] = (from * (1 - weight) + to * weight) / left;
        if (right) texture.data[b + c] = (to * (1 - weight) + from * weight) / right;
      }
      texture.data[a + 3] = left;
      texture.data[b + 3] = right;
    }
    context.putImageData(texture, 0, 0);
  }
  return art;
}

export function environmentPreview(environment, images) {
  const layers = environment.layers.map((layer, index) => ({ ...layer, art: layerImage(layer, environment.seed + index * 8191, images) }))
    .sort((a, b) => a.depth - b.depth);
  const lights = Object.fromEntries(environment.lights.map((light) => {
    const maps = lightMaps(light, images.raster);
    const art = surface(light.size, light.size), mask = surface(light.size, light.size);
    art.getContext('2d').putImageData(new ImageData(maps.cookie, light.size, light.size), 0, 0);
    const pixels = art.getContext('2d').getImageData(0, 0, light.size, light.size);
    for (let i = 3; i < pixels.data.length; i += 4) if (maps.shadow[i]) pixels.data[i] *= 1 - (environment.shadowStrength ?? 0.82);
    art.getContext('2d').putImageData(pixels, 0, 0);
    mask.getContext('2d').putImageData(new ImageData(maps.shadow, light.size, light.size), 0, 0);
    return [light.name, { ...light, art, mask, maps }];
  }));
  return { environment, layers, lights, images, duration: environment.duration, markers: environment.phases.map(({ name, at }) => ({ name, timeMs: at })) };
}

function paintLayer(context, layer, width, height, pan, phase) {
  const top = Math.round(height * layer.y - layer.size / 2);
  const offset = Math.round(pan * layer.depth);
  context.save();
  if (layer.kind === 'stars') {
    const daylight = (phase.zenith[0] + phase.zenith[1] + phase.zenith[2]) / 765;
    context.globalAlpha = Math.max(.04, 1 - daylight * 2.1);
  }
  if (layer.kind === 'fog') context.globalAlpha = phase.weather === 'fog' ? 1 : .47;
  if (layer.repeat === 'fixed') {
    const left = (width - layer.size) / 2 - offset;
    context.drawImage(layer.art, left, top);
  } else {
    const start = -modulo(offset, layer.size);
    for (let x = start; x < width; x += layer.size) context.drawImage(layer.art, x, top);
  }
  if (layer.kind === 'ridge' && layer.repeat === 'tile' && top + layer.size < height) {
    context.fillStyle = rgb(hue(layer.color, -29));
    context.fillRect(0, top + layer.size, width, height - top - layer.size);
  }
  context.restore();
}

function drawProp(context, prop, images, time, phase) {
  const beat = modulo(time, prop.loop) / prop.loop * tau;
  const color = prop.color.map((channel, i) => Math.round(channel * (.43 + phase.ambient[i] / 448)));
  const glow = rgb(color, .78 + Math.cos(beat + Math.sin(beat * 3)) * .18);
  context.strokeStyle = '#253444';
  context.lineWidth = .075;
  if (prop.kind === 'image') {
    context.globalAlpha = .58 + phase.ambient.reduce((sum, channel) => sum + channel, 0) / 1822;
    context.drawImage(images.image(prop.sprite, time).canvas, -.5, -.5, 1, 1);
  }
  if (prop.kind === 'torch') {
    context.fillStyle = '#382D37';
    context.fillRect(-.08, -.04, .16, .53);
    const root = .08;
    context.fillStyle = glow;
    context.beginPath();
    context.moveTo(-.26, root);
    context.quadraticCurveTo(-.45, -.15, Math.sin(beat) * .14, -.54 - Math.cos(beat) * .05);
    context.quadraticCurveTo(.37, -.27, .23, root);
    context.closePath();
    context.fill();
    ellipse(context, 0, -.025, .094, .14, '#FFF2C7');
  }
  if (prop.kind === 'crystal') {
    for (const [x, scale] of [[-.26, .55], [.21, .73], [0, 1]]) {
      context.fillStyle = glow;
      context.beginPath();
      context.moveTo(x - .18 * scale, .47);
      context.lineTo(x - .28 * scale, -.16 * scale);
      context.lineTo(x + .03, -.51 * scale + .035 * Math.sin(beat));
      context.lineTo(x + .23 * scale, -.15 * scale);
      context.lineTo(x + .17 * scale, .47);
      context.closePath();
      context.fill();
      context.stroke();
    }
  }
  if (prop.kind === 'sign' || prop.kind === 'window') {
    context.fillStyle = '#1D253A';
    context.fillRect(-.44, -.36, .88, .72);
    context.fillStyle = glow;
    context.fillRect(-.36, -.27, .72, .54);
    context.fillStyle = '#27364A';
    if (prop.kind === 'window') {
      context.fillRect(-.035, -.29, .07, .58);
      context.fillRect(-.36, -.028, .72, .056);
    } else {
      context.fillRect(-.22, -.08, .30, .16);
      context.beginPath();
      context.moveTo(.02, -.19);
      context.lineTo(.22, 0);
      context.lineTo(.02, .19);
      context.fill();
    }
  }
  if (prop.kind === 'fan') {
    ellipse(context, 0, 0, .49, .49, '#253246');
    ellipse(context, 0, 0, .41, .41, '#101A2C');
    context.rotate(beat);
    for (let i = 0; i < 4; i++) {
      ellipse(context, .17, -.05, .21, .09, glow);
      context.rotate(tau / 4);
    }
    ellipse(context, 0, 0, .09, .09, '#CCD9D9');
  }
}

export function paintEnvironmentProp(context, prop, images, time, x, y, phase = { ambient: [255, 255, 255] }) {
  context.save();
  context.translate(x, y);
  context.scale(prop.size, prop.size);
  drawProp(context, prop, images, time, phase);
  context.restore();
}

function precipitation(context, width, height, time, phase, seed, pan) {
  if (phase.weather !== 'snow' && phase.weather !== 'rain') return;
  const snow = phase.weather === 'snow';
  context.strokeStyle = snow ? '#EAF2FE88' : '#B2D7ED64';
  context.lineWidth = snow ? 1.5 : .75;
  context.beginPath();
  for (let i = 0; i < (snow ? 80 : 115); i++) {
    const x = modulo(width * noise(seed, i) + time * (snow ? .014 : -.062) - pan * .7, width);
    const y = modulo(height * noise(seed + 1531, i) + time * (snow ? .041 : .21), height);
    context.moveTo(x, y);
    context.lineTo(x + (snow ? 1 : -3), y + (snow ? .8 : 13));
  }
  context.stroke();
}

function showLight(context, light, x, y, strength, masks) {
  const { size, art, mask } = light;
  context.save();
  context.globalCompositeOperation = masks ? 'source-over' : 'screen';
  context.globalAlpha = strength;
  context.drawImage(masks ? mask : art, x - size / 2, y - size / 2);
  context.restore();
}

export function paintEnvironment(canvas, preview, time, { pan = 0, lighting = true, seams = false, masks = false, fixedPhase } = {}) {
  const { environment, layers, lights, images } = preview;
  const phase = phaseAt(environment, fixedPhase === undefined ? time : fixedPhase);
  const scale = canvas.height / environment.height;
  const width = canvas.width / scale;
  const height = environment.height;
  const context = canvas.getContext('2d');
  context.save();
  context.setTransform(scale, 0, 0, scale, 0, 0);
  const sky = context.createLinearGradient(0, 0, 0, height);
  sky.addColorStop(0, rgb(phase.zenith));
  sky.addColorStop(.88, rgb(phase.horizon));
  context.fillStyle = sky;
  context.fillRect(0, 0, width, height);
  context.imageSmoothingEnabled = false;
  for (const layer of layers) paintLayer(context, layer, width, height, pan, phase);
  if (lighting) {
    const strength = masks ? 1 : environment.lightStrength ?? 1;
    const attached = new Set(environment.props.map(({ light }) => light));
    for (const light of Object.values(lights)) {
      if (!attached.has(light.name)) showLight(context, light, light.at[0] - pan, light.at[1], .8 * strength, masks);
    }
    for (const prop of environment.props) {
      if (!prop.light) continue;
      const light = lights[prop.light];
      const flicker = .76 + Math.sin(time / prop.loop * tau) * .12;
      showLight(context, light, prop.at[0] + prop.socket[0] - pan * prop.depth, prop.at[1] + prop.socket[1], flicker * strength, masks);
    }
  }
  for (const prop of environment.props) paintEnvironmentProp(context, prop, images, time, prop.at[0] - pan * prop.depth, prop.at[1], phase);
  precipitation(context, width, height, time, phase, environment.seed, pan);
  if (seams) for (const layer of layers.filter(({ repeat }) => repeat === 'tile')) {
    const start = -modulo(Math.round(pan * layer.depth), layer.size);
    context.strokeStyle = rgb(hue(layer.color, 80), .76);
    for (let x = start; x < width; x += layer.size) {
      context.beginPath();
      context.moveTo(x + .5, Math.max(0, height * layer.y - layer.size / 2));
      context.lineTo(x + .5, Math.min(height, height * layer.y + layer.size / 2));
      context.stroke();
    }
  }
  context.restore();
}

export function measureLayerSeams(art) {
  const { width, height } = art;
  const pixels = art.getContext('2d').getImageData(0, 0, width, height).data;
  let horizontalSeam = 0, horizontalInside = 0, verticalSeam = 0, verticalInside = 0;
  const pitch = width * 4;
  for (let y = 0; y < height; y++) {
    const first = y * pitch;
    const last = first + pitch - 4;
    for (let color = 0; color < 4; color++) {
      horizontalSeam += Math.abs(pixels[first + color] - pixels[last + color]);
    }
    for (let byte = 0; byte < pitch; byte++) {
      const at = first + byte;
      if (byte >= 4) horizontalInside += Math.abs(pixels[at] - pixels[at - 4]);
      if (y) verticalInside += Math.abs(pixels[at] - pixels[at - pitch]);
      else verticalSeam += Math.abs(pixels[byte] - pixels[(height - 1) * pitch + byte]);
    }
  }
  const mean = (sum, samples) => Math.round(sum / Math.max(1, samples) * 100) / 100;
  return { boundaryMean: mean(horizontalSeam, height * 4), internalMean: mean(horizontalInside, height * (pitch - 4)),
    verticalBoundaryMean: mean(verticalSeam, pitch), verticalInternalMean: mean(verticalInside, (height - 1) * pitch) };
}

export async function compareLayerStorage(layer, targetWidth) {
  const { art } = layer;
  const native = await art.convertToBlob({ type: 'image/png' });
  const compact = await art.convertToBlob({ type: 'image/webp', quality: .83 });
  if (compact.type !== 'image/webp') return { pngBytes: native.size };
  const full = surface(Math.max(art.width, targetWidth), art.height);
  for (let x = 0; x < full.width; x += art.width) full.getContext('2d').drawImage(art, x, 0);
  const expanded = await full.convertToBlob({ type: 'image/png' });
  const bitmap = await createImageBitmap(compact);
  const decoded = surface(art.width, art.height);
  decoded.getContext('2d').drawImage(bitmap, 0, 0);
  bitmap.close();
  const input = art.getContext('2d').getImageData(0, 0, art.width, art.height).data;
  const output = decoded.getContext('2d').getImageData(0, 0, art.width, art.height).data;
  let error = 0;
  for (let i = 0; i < input.length; i++) {
    const delta = i % 4 === 3 ? input[i] - output[i]
      : (input[i] * input[i - i % 4 + 3] - output[i] * output[i - i % 4 + 3]) / 255;
    error += delta * delta;
  }
  return { pngBytes: native.size, tiledWidth: full.width, fullPngBytes: expanded.size, webpBytes: compact.size,
    rmse: Math.round(Math.sqrt(error / input.length) * 100) / 100, webp: new Uint8Array(await compact.arrayBuffer()) };
}
