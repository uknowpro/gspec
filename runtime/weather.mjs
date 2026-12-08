import { seededRandom } from './random.mjs';
import { curveAt } from './parameters.mjs';
import { areaContains } from './area-shapes.mjs';

const profiles = {
  rain: { count: 185, speed: 190, length: 17, wind: -15 },
  snow: { count: 128, speed: 42, length: 1.8, wind: -24 },
  dust: { count: 150, speed: 12, length: 2.4, wind: 96 },
  leaves: { count: 70, speed: 34, length: 4, wind: 48 },
  embers: { count: 88, speed: -42, length: 2.6, wind: 24 },
  fog: { count: 16, speed: 0, length: 90, wind: 13 },
};
const depthLevels = [0.35, 0.68, 1];
const modulo = (value, range) => ((value % range) + range) % range;

export function weatherWakeAt(surfaces, x, y, wind, length) {
  if (!length || Math.abs(wind) < 1) return 0;
  let wake = 0;
  for (const surface of surfaces) {
    if (!['roof', 'ledge'].includes(surface.kind)) continue;
    const edge = wind > 0 ? surface.x + surface.width : surface.x;
    const distance = (x - edge) * Math.sign(wind);
    const height = surface.height ?? 0;
    const spread = Math.max(10, height * 1.25);
    const cross = Math.abs(y - surface.y - height / 2);
    if (distance < 0 || distance > length || cross > spread) continue;
    wake = Math.max(wake, (1 - distance / length) * (1 - cross / spread));
  }
  return wake;
}

export function weatherFrame(event, plan, progress, time, view, detail = 'authored') {
  const mode = event.weatherKind ?? 'rain';
  const profile = profiles[mode];
  const bounds = event.weatherWorld && plan.weatherScene?.worldBounds ? plan.weatherScene.worldBounds
    : { x: event.x - (event.areaWidth ?? plan.width) / 2, y: event.y - (event.areaHeight ?? plan.height) / 2,
      width: event.areaWidth ?? plan.width, height: event.areaHeight ?? plan.height };
  const detailScale = detail === 'economy' ? 0.36 : detail === 'balanced' ? 0.68 : 1;
  const amount = event.weatherCount ?? profile.count;
  const cycle = plan.loop ? Math.floor(time / plan.duration) : 0;
  const variation = (event.weatherVariation ?? 0) / 100;
  const density = (event.weatherDensity ? curveAt(event.weatherDensity, progress) : 1) *
    (1 - variation * 0.5 + variation * 0.5 * Math.cos((cycle + progress) * 2.4 + time / 3800));
  const boundedDensity = Math.min((event.weatherDensityMax ?? Infinity) / 100, Math.max((event.weatherDensityMin ?? 0) / 100, density));
  const count = Math.min(700, Math.round(amount * detailScale * boundedDensity));
  const speed = event.weatherSpeed ?? profile.speed;
  const length = event.weatherLength ?? profile.length;
  const wind = event.weatherWind ?? profile.wind;
  const verticalWind = event.windY ?? 0;
  const fogHeight = (event.weatherFogHeight ?? 75) / 100;
  const shelter = (event.areaExclude ?? []).map((name) => plan.areaShapes?.[name] ?? []);
  const included = (event.areaInclude ?? []).flatMap((name) => plan.areaShapes?.[name] ?? []);
  const field = plan.areaShapes?.[event.fieldVisualArea];
  const sheltered = (point) => {
    const covers = (shapes) => shapes.some((shape) => areaContains(shape, point));
    return event.weatherShelterRule === 'intersection' ? shelter.length > 0 && shelter.every(covers) : shelter.some(covers);
  };
  const permitted = (point) => (!event.fieldVisualArea || field?.some((shape) => areaContains(shape, point))) &&
    (!event.areaInclude || included.some((shape) => areaContains(shape, point))) && !sheltered(point);
  const surfaces = plan.weatherScene?.surfaces ?? [];
  const deposits = (event.weatherAccumulation ?? 0) / 100;
  const seconds = plan.loop ? time / 1000 : progress * event.lifetime / 1000;
  const gust = event.weatherGust ?? 0;
  const rate = 2000 * Math.PI / (event.weatherGustPeriod ?? 2200);
  const windAt = wind + gust * Math.sin(seconds * rate);
  const travel = (time) => time * wind + gust * (1 - Math.cos(time * rate)) / rate;
  const drift = travel(seconds);
  const edgeFade = event.weatherEdgeFade ?? 0;
  const random = seededRandom(event.seed);
  const points = [], contacts = [];
  for (let i = 0; i < count; i++) {
    const depth = depthLevels[i % depthLevels.length];
    const xBase = random() * bounds.width, yBase = random() * bounds.height;
    const jitter = 0.55 + random() * 0.9;
    const phase = random() * Math.PI * 2;
    const wave = mode === 'rain' ? 0 : Math.sin(seconds * (depth + 0.8) + phase) * (mode === 'fog' ? 8 : 16);
    const dx = drift * depth * jitter;
    const velocity = (speed * depth * jitter + verticalWind * 0.08);
    const dy = seconds * velocity;
    const x = bounds.x + modulo(xBase + dx + wave, bounds.width) + (view?.x ?? 0) * (1 - depth);
    const ySpan = mode === 'fog' ? bounds.height * fogHeight : bounds.height;
    let y = bounds.y + bounds.height - ySpan + modulo(yBase + dy, Math.max(1, ySpan)) + (view?.y ?? 0) * (1 - depth);
    const wake = mode === 'snow' ? weatherWakeAt(surfaces, x, y, windAt, event.weatherWake) : 0;
    if (wake && jitter < 0.55 + 0.37 * wake) continue;
    y += wake * Math.sin(seconds * 11 + phase) * 9;
    if (!permitted({ x, y })) continue;
    const edge = edgeFade ? Math.max(0, Math.min(1, Math.min(x - bounds.x, bounds.x + bounds.width - x,
      y - bounds.y, bounds.y + bounds.height - y) / edgeFade)) : 1;
    if (phase / (2 * Math.PI) >= edge) continue;
    if (mode === 'rain' && event.weatherSplash && velocity > 0) {
      for (const surface of surfaces) {
        if (surface.kind !== 'water' || y < surface.y || y - surface.y > velocity * 0.28) continue;
        const age = (y - surface.y) / velocity;
        const hitX = x - (drift - travel(seconds - age)) * depth * jitter;
        if (hitX < surface.x || hitX > surface.x + surface.width || !permitted({ x: hitX, y: surface.y })) continue;
        contacts.push({ x: hitX, y: surface.y, age, depth });
      }
    }
    const opacity = depth * (0.3 + jitter * 0.25) * Math.min(1, boundedDensity) * edge * (1 - wake * 0.48);
    points.push({ x, y, depth, length: length * (0.35 + depth * 0.9) * jitter, opacity, angle: phase + seconds * depth,
      trailX: windAt * depth * jitter * 0.032 * (1 - wake * 0.68), trailY: velocity * 0.044 });
  }
  const height = event.weatherDepositCurve
    ? 8 * Math.max(0, Math.min(1, curveAt(event.weatherDepositCurve, progress)))
    : Math.min(8, seconds * Math.max(0, boundedDensity) * (1 + Math.abs(wind) / 160));
  const accumulation = deposits ? surfaces.filter(({ kind }) => ['ground', 'roof', 'ledge'].includes(kind))
    .map(({ x, y, width }) => ({ x, y, width, height: deposits * height })) : [];
  return { points, contacts, accumulation };
}

export function paintWeather(context, event, frame) {
  const kind = event.weatherKind ?? 'rain';
  const opacity = context.globalAlpha;
  context.fillStyle = event.color;
  context.strokeStyle = event.color;
  context.lineCap = 'round';
  for (const point of frame.points) {
    const { depth, length, angle, trailX, trailY } = point;
    const x = point.x - event.x, y = point.y - event.y;
    context.globalAlpha = opacity * point.opacity;
    if (kind === 'rain') {
      context.lineWidth = 0.4 + depth * 0.95;
      context.beginPath();
      context.moveTo(x, y);
      context.lineTo(x - trailX - (event.weatherWind ?? -15) * length / 420, y - Math.max(length, trailY));
      context.stroke();
    } else if (kind === 'fog') {
      const fade = context.createRadialGradient(x, y, 0, x, y, length);
      fade.addColorStop(0, event.color);
      fade.addColorStop(1, event.color + '00');
      context.fillStyle = fade;
      context.globalAlpha *= 0.3;
      context.beginPath();
      context.ellipse(x, y, length, length * 0.35, 0, 0, Math.PI * 2);
      context.fill();
    } else {
      context.beginPath();
      const snowStreak = kind === 'snow' ? (event.weatherSnowStreak ?? 0) / 100 : 0;
      const aspect = kind === 'leaves' ? 0.34 : kind === 'dust' ? 0.52 : 0.92;
      const ellipseAngle = snowStreak ? Math.atan2(trailY, trailX) : angle;
      context.ellipse(x, y, length + Math.abs(trailX) * snowStreak, length * aspect * (1 - snowStreak * 0.37),
        ellipseAngle, 0, Math.PI * 2);
      context.fill();
      if (kind === 'snow' && depth >= 0.68) {
        context.fillStyle = event.coreColor ?? '#FFFFFF';
        context.globalAlpha *= 0.62;
        context.fillRect(x - 0.3, y - 0.3, 0.8, 0.8);
        context.fillStyle = event.color;
      }
    }
  }
  context.fillStyle = event.coreColor ?? event.color;
  context.strokeStyle = event.coreColor ?? event.color;
  for (const { x, y, height, width } of frame.accumulation) {
    context.globalAlpha = opacity * 0.84;
    context.fillRect(x - event.x, y - height - event.y, width, height);
  }
  for (const { x, y, age, depth } of frame.contacts) {
    const spread = (2 + age * 42) * depth;
    context.globalAlpha = opacity * (1 - age / 0.28) * 0.58;
    context.lineWidth = 0.55;
    context.beginPath();
    context.ellipse(x - event.x, y - event.y, spread, spread * 0.36, 0, 0, Math.PI * 2);
    context.stroke();
    context.fillRect(x - event.x - 0.4, y - event.y - 6 * Math.sin(age / 0.28 * Math.PI), 0.8, 1.8);
  }
}
