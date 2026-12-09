// Benchmark loop shared by benchmark.mjs in Node and in the browser page it serves.

// Shared by the Node and browser runs: keeps `count` instances alive and times update + draw.
// With `nextFrame` (requestAnimationFrame in a browser) it also records the interval between
// displayed frames, which includes the GPU and compositor work the CPU timing cannot see.
export async function measure({ gspec, names, count, context, frames = 90, warmup = 15, frameMs = 1000 / 60, flush = () => {}, nextFrame }) {
  let seed = 7;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const levels = names.map((name) => gspec.levels(name));
  const spawn = () => {
    const pick = Math.floor(random() * names.length);
    const available = levels[pick];
    const level = available.length ? available[Math.floor(random() * available.length)] : undefined;
    const variant = random();
    gspec.play(names[pick], { x: 40 + random() * 1200, y: 40 + random() * 640, level,
      flipX: variant < .5, rotation: variant > .8 ? random() * Math.PI : 0, scale: variant > .9 ? 1.25 : 1,
      alpha: variant > .7 ? .8 : 1, tint: variant > .95 ? '#88CCFF' : undefined });
  };
  const times = [];
  const intervals = [];
  let previous;
  for (let frame = 0; frame < warmup + frames; frame++) {
    if (nextFrame) {
      const stamp = await nextFrame();
      if (frame > warmup) intervals.push(stamp - previous);
      previous = stamp;
    }
    const start = performance.now();
    gspec.update(frameMs);
    while (gspec.count < count) spawn();
    context.clearRect?.(0, 0, 1280, 720);
    gspec.draw(context);
    flush();
    if (frame >= warmup) times.push(performance.now() - start);
  }
  const summary = (values) => {
    values.sort((a, b) => a - b);
    return { mean: +(values.reduce((sum, value) => sum + value, 0) / values.length).toFixed(3),
      p95: +values[Math.min(values.length - 1, Math.floor(values.length * .95))].toFixed(3) };
  };
  const cpu = summary(times);
  const interval = intervals.length ? summary(intervals) : undefined;
  const stats = gspec.stats();
  gspec.stopAll();
  gspec.update(0);
  return { instances: count, meanMs: cpu.mean, p95Ms: cpu.p95, frameMs: interval?.mean, frameP95Ms: interval?.p95,
    created: stats.created, playersCreated: stats.playersCreated };
}
