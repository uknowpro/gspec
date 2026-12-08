const engines = {
  unity: { units: 100, y: -1, angle: -1, radians: false },
  godot: { units: 1, y: 1, angle: 1, radians: true },
  gamemaker: { units: 1, y: 1, angle: -1, radians: false },
  web: { units: 1, y: 1, angle: 1, radians: true },
};

export function engineCoordinates(engine, { x = 0, y = 0, degrees = 0, milliseconds = 0 } = {}, pixelsPerUnit) {
  const target = Object.hasOwn(engines, engine) ? engines[engine] : undefined;
  if (!target || ![x, y, degrees, milliseconds].every(Number.isFinite)) throw new RangeError('Choose a supported engine and finite coordinates.');
  const scale = pixelsPerUnit ?? target.units;
  if (!Number.isFinite(scale) || scale <= 0) throw new RangeError('Pixels per unit must be positive.');
  const angle = degrees * target.angle * (target.radians ? Math.PI / 180 : 1);
  return { x: x / scale, y: y ? y * target.y / scale : 0, angle: angle || 0, seconds: milliseconds / 1000 };
}

export function engineStageCoordinates(engine, { x, y, depth = 0, height = 0, angle = 0 }, pixelsPerUnit) {
  if (![depth, height].every(Number.isFinite)) throw new RangeError('Depth and height must be finite.');
  const flat = engineCoordinates(engine, { x, y, degrees: angle }, pixelsPerUnit);
  const scale = pixelsPerUnit ?? engines[engine].units;
  return { ...flat, depth: depth / scale, height: height / scale };
}
