import { motionPoint } from '../runtime/motion.mjs';
import { activeMotionTime } from '../runtime/motion-state.mjs';
import { impactAt } from '../runtime/timeline.mjs';
import { frameCoverage, summarizeCoverage } from '../runtime/quality.mjs';
import { motionClipTimes } from '../runtime/motion-clip.mjs';
import { wallDuration } from '../runtime/clocks.mjs';
import { runCanvasRender } from './render-work.mjs';

const textureLimit = 4096;
const maxFrames = 5000;
const maxPixels = 128_000_000;
const encoder = new TextEncoder();

export function layoutFrames({ name, width, height, fps, duration, mode, pivot, trim = false, frameTimesMs, measure = false,
  padding = 0, alphaThreshold = 0, matte, texture = false, audioOnly = false }) {
  if (audioOnly) {
    if (!/^[a-z][\w-]*$/i.test(name) || !Number.isFinite(duration) || duration <= 0) throw new RangeError('Provide an output name and duration.');
    return { version: 1, name, fps, width, height, durationMs: Math.round(duration * 1000), pivot, measure, pages: [], frames: [] };
  }
  const minSide = texture ? 1 : 16;
  if (![width, height, fps].every(Number.isInteger) || width < minSide || height < minSide || width > 2048
    || height > 2048 || fps < 1 || fps > 120 || !Number.isFinite(duration) || duration <= 0) {
    throw new RangeError('해상도 16–2048, FPS 1–120, 양수인 재생 시간이 필요합니다.');
  }
  const atlas = mode === 'atlas' || mode === 'stable-atlas';
  if (!['sheet', 'strip', 'frames'].includes(mode) && !atlas || !/^[a-z][\w-]*$/i.test(name)) {
    throw new TypeError('지원하지 않는 출력 이름 또는 포맷입니다.');
  }
  if (!Number.isInteger(padding) || padding < 0 || padding > 16 || (padding && !atlas) ||
      !Number.isInteger(alphaThreshold) || alphaThreshold < 0 || alphaThreshold > 254 ||
      matte != null && (typeof matte !== 'string' || !/^#[0-9a-f]{6}$/i.test(matte))) throw new RangeError('Invalid padding or alpha options.');
  if (frameTimesMs != null && (!Array.isArray(frameTimesMs) || frameTimesMs.length > maxFrames || frameTimesMs[0] !== 0 ||
      frameTimesMs.some((time, index) => !Number.isFinite(time) || time >= duration * 1000 || index && time - frameTimesMs[index - 1] < 0.001))) {
    throw new RangeError('Provide increasing frameTimesMs starting at zero and ending before the timeline ends.');
  }
  const count = frameTimesMs?.length ?? Math.max(1, Math.ceil(duration * fps - 1e-9));
  if (count > maxFrames || count * width * height > maxPixels) {
    throw new RangeError('출력이 너무 큽니다. 해상도나 FPS를 줄여 주세요.');
  }
  let columns = Math.min(count, Math.floor(textureLimit / width));
  let rows = Math.floor(textureLimit / height);
  if (mode === 'frames') columns = rows = 1;
  else if (mode === 'strip') rows = 1;
  else columns = Math.min(columns, Math.max(1, Math.ceil(Math.sqrt(count * height / width))));

  const perPage = columns * rows;
  const pages = [];
  const frames = [];
  for (let first = 0; first < count; first += perPage) {
    const pageCount = Math.min(perPage, count - first);
    const ordinal = String(pages.length + 1).padStart(mode === 'frames' ? 4 : 2, '0');
    const base = count > perPage ? `${name}-${ordinal}` : name;
    const file = mode === 'strip' ? `${base}_strip${pageCount}.png` : `${base}.png`;
    pages.push({ file, frameCount: pageCount, width: Math.min(columns, pageCount) * width, height: Math.ceil(pageCount / columns) * height });
    for (let index = 0; index < pageCount; index++) {
      const frame = first + index;
      const time = frameTimesMs ? frameTimesMs[frame] / 1000 : frame / fps;
      const until = frameTimesMs ? (frameTimesMs[frame + 1] ?? duration * 1000) / 1000 : Math.min(duration, (frame + 1) / fps);
      frames.push({
        file, x: index % columns * width, y: Math.floor(index / columns) * height, width, height,
        timeMs: Number((time * 1000).toFixed(3)),
        durationMs: Number(((until - time) * 1000).toFixed(3)),
      });
    }
  }
  return { version: trim || atlas ? 2 : 1, name, fps, width, height, durationMs: Number((duration * 1000).toFixed(3)), pivot, pages, frames,
    ...(frameTimesMs && { variableFrameRate: true }), ...(atlas && { packing: mode, padding }),
    ...(alphaThreshold && { alphaThreshold }), ...(matte && { matte }), ...(measure && { measure: true }) };
}

export function motionExport(plan, exact = true) {
  const motion = plan?.motions?.find((entry) => entry.declared && entry.clip);
  if (!motion) return {};
  const chapter = motion.declared.clipPlayback;
  const rate = motion.playbackRate ?? 1;
  const exposures = exact ? rate ? motionClipTimes(motion.clip, motion.clipDuration * rate).map((time) => time / rate) : [0] : undefined;
  return {
    ...(exposures && { frameTimesMs: exposures.map((time) => motion.clock
      ? wallDuration(motion.clock, 0, time, plan.duration) : time) }),
    loop: Boolean(plan.loop),
    motionClip: { name: motion.name, playback: chapter, rootMode: motion.clipRootMode,
      ...(motion.clip.loopRange && { loopRange: motion.clip.loopRange }),
      root: (motion.root ?? []).map(({ time, x, y, ease }) => ({ timeMs: time, x, y, ease })) },
  };
}

export function alphaBounds(data, width, height, threshold = 0) {
  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    if (data[(y * width + x) * 4 + 3] <= threshold) continue;
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    maxX = Math.max(maxX, x);
    maxY = Math.max(maxY, y);
  }
  return maxX < 0 ? { offsetX: 0, offsetY: 0, width: 1, height: 1 }
    : { offsetX: minX, offsetY: minY, width: maxX - minX + 1, height: maxY - minY + 1 };
}

export function packAtlas(name, frames, padding = 0, limit = textureLimit) {
  const pages = [];
  const sorted = [...frames].sort((a, b) => b.height - a.height || b.width - a.width || a.timeMs - b.timeMs);
  for (const frame of sorted) {
    const width = frame.width + 2 * padding;
    const height = frame.height + 2 * padding;
    if (width > limit || height > limit) throw new RangeError('A padded frame exceeds the atlas limit.');
    let page = pages.find((entry) => entry.shelves.some((row) => width <= limit - row.x && height <= row.height));
    let row = page?.shelves.find((shelf) => width <= limit - shelf.x && height <= shelf.height);
    if (!row) {
      page = pages.find((entry) => height <= limit - entry.height);
      if (!page) {
        page = { file: `${name}-${String(pages.length + 1).padStart(2, '0')}.png`, width: 0, height: 0, frames: [], shelves: [] };
        pages.push(page);
      }
      row = { x: 0, y: page.height, height };
      page.shelves.push(row);
      page.height += height;
    }
    Object.assign(frame, { file: page.file, x: row.x + padding, y: row.y + padding });
    row.x += width;
    page.width = Math.max(page.width, row.x);
    page.frames.push(frame);
  }
  return pages.map(({ shelves, frames, ...page }) => ({ ...page, frameCount: frames.length, frames }));
}

export function packStableAtlas({ name, width, height, frames, padding }, limit = textureLimit) {
  const stepX = width + 2 * padding, stepY = height + 2 * padding;
  const columns = Math.floor(limit / stepX), rows = Math.floor(limit / stepY);
  const slots = columns * rows;
  if (!slots) throw new RangeError('The stable atlas slot exceeds the texture limit.');
  const pages = [];
  for (let first = 0; first < frames.length; first += slots) {
    const cells = frames.slice(first, first + slots);
    const file = `${name}-${String(pages.length + 1).padStart(2, '0')}.png`;
    for (const [index, frame] of cells.entries()) Object.assign(frame, {
      file, x: index % columns * stepX + padding, y: Math.floor(index / columns) * stepY + padding,
    });
    pages.push({ file, width: Math.min(columns, cells.length) * stepX, height: Math.ceil(cells.length / columns) * stepY,
      frames: cells, frameCount: cells.length });
  }
  return pages;
}

const hash = async (bytes) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))]
  .map((value) => value.toString(16).padStart(2, '0')).join('');

export async function buildFingerprint(metadata, files) {
  const dependencies = [];
  for (const { name, bytes } of [...files].sort((a, b) => a.name < b.name ? -1 : a.name > b.name ? 1 : 0)) {
    dependencies.push([name, await hash(bytes)]);
  }
  const canonical = JSON.stringify({ metadata, dependencies }, (_, value) => {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return value;
    return Object.fromEntries(Object.keys(value).sort().map((key) => [key, value[key]]));
  });
  return hash(encoder.encode(canonical));
}

export async function zipBuildFiles(files, identity = {}, signal) {
  const contents = [];
  for (const { name, bytes } of files) {
    signal?.throwIfAborted();
    contents.push({ name, size: bytes.length, sha256: await hash(bytes) });
  }
  signal?.throwIfAborted();
  const bytes = encoder.encode(JSON.stringify({ version: 1, ...identity, contents }, null, 2));
  return zipFiles([...files, { name: 'gspec-contents.json', bytes }]);
}

const crcTable = Uint32Array.from({ length: 256 }, (_, value) => {
  let result = value;
  for (let bit = 0; bit < 8; bit++) result = result & 1 ? 0xedb88320 ^ (result >>> 1) : result >>> 1;
  return result >>> 0;
});

function crc32(data) {
  let crc = 0xffffffff;
  for (const byte of data) crc = crcTable[(crc ^ byte) & 255] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

export function zipFiles(files) {
  const names = new Map();
  for (const { name } of files) {
    const lower = name.toLowerCase();
    if (names.has(lower)) throw new RangeError('Output filenames conflict: ' + names.get(lower) + ' and ' + name + '.');
    names.set(lower, name);
  }
  const local = [];
  const directory = [];
  let offset = 0;
  let directorySize = 0;
  for (const { name, bytes } of files) {
    const filename = encoder.encode(name);
    const localHeader = new DataView(new ArrayBuffer(30 + filename.length));
    const entry = new DataView(new ArrayBuffer(46 + filename.length));
    const crc = crc32(bytes);
    localHeader.setUint32(0, 0x04034b50, true);
    localHeader.setUint16(4, 20, true);
    localHeader.setUint16(6, 0x0800, true);
    localHeader.setUint16(12, 0x0021, true);
    localHeader.setUint32(14, crc, true);
    localHeader.setUint32(18, bytes.length, true);
    localHeader.setUint32(22, bytes.length, true);
    localHeader.setUint16(26, filename.length, true);
    new Uint8Array(localHeader.buffer).set(filename, 30);
    entry.setUint32(0, 0x02014b50, true);
    entry.setUint16(4, 20, true);
    entry.setUint16(6, 20, true);
    entry.setUint16(8, 0x0800, true);
    entry.setUint16(14, 0x0021, true);
    entry.setUint32(16, crc, true);
    entry.setUint32(20, bytes.length, true);
    entry.setUint32(24, bytes.length, true);
    entry.setUint16(28, filename.length, true);
    entry.setUint32(42, offset, true);
    new Uint8Array(entry.buffer).set(filename, 46);
    local.push(localHeader.buffer, bytes);
    directory.push(entry.buffer);
    offset += localHeader.byteLength + bytes.length;
    directorySize += entry.byteLength;
  }
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, files.length, true);
  end.setUint16(10, files.length, true);
  end.setUint32(12, directorySize, true);
  end.setUint32(16, offset, true);
  return new Blob([...local, ...directory, end.buffer], { type: 'application/zip' });
}

export function asPNG(canvas) {
  return new Promise((resolve, reject) => canvas.toBlob((blob) => {
    if (blob) resolve(blob.arrayBuffer());
    else reject(new Error('PNG 파일을 생성할 수 없습니다.'));
  }, 'image/png'));
}

export async function rgbaPNG(width, height, pixels) {
  const stride = width * 4;
  const raw = new Uint8Array((stride + 1) * height);
  for (let y = 0; y < height; y++) raw.set(pixels.subarray(y * stride, (y + 1) * stride), y * (stride + 1) + 1);
  function chunk(name, bytes) {
    const data = new Uint8Array(bytes.length + 12);
    const view = new DataView(data.buffer);
    view.setUint32(0, bytes.length);
    data.set(encoder.encode(name), 4);
    data.set(bytes, 8);
    view.setUint32(data.length - 4, crc32(data.subarray(4, data.length - 4)));
    return data;
  }
  const header = new DataView(new ArrayBuffer(13));
  header.setUint32(0, width);
  header.setUint32(4, height);
  header.setUint8(8, 8);
  header.setUint8(9, 6);
  const compressed = new Uint8Array(await new Response(new Blob([raw]).stream()
    .pipeThrough(new CompressionStream('deflate'))).arrayBuffer());
  return new Uint8Array(await new Blob([
    Uint8Array.of(137, 80, 78, 71, 13, 10, 26, 10),
    chunk('IHDR', new Uint8Array(header.buffer)),
    chunk('IDAT', compressed),
    chunk('IEND', new Uint8Array()),
  ]).arrayBuffer());
}

function recordMotionPoints(frame, plan) {
  const impact = impactAt(plan, frame.timeMs);
  const time = impact.motionTime ?? impact.time;
  const active = plan.motions.filter((motion) => activeMotionTime(motion, time) !== undefined);
  if (!active.length) return;
  const names = new Set(active.map(({ name }) => name));
  const position = (motion, local) => {
    const { x, y } = motionPoint(motion, time, local);
    return { x: Number((x * frame.width / plan.width).toFixed(4)), y: Number((y * frame.height / plan.height).toFixed(4)) };
  };
  frame.motionPivots = Object.fromEntries(active.map((motion) => [motion.name, position(motion, { x: 0, y: 0 })]));
  const attachments = [...plan.joints.values()].filter(({ motion }) => names.has(motion));
  if (attachments.length) frame.attachments = Object.fromEntries(
    attachments.map((joint) => [joint.name, position(plan.motionByName.get(joint.motion), joint)]),
  );
  frame.points = Object.entries(frame.motionPivots).map(([name, point]) => ({ name, kind: 'motion', ...point }))
    .concat(Object.entries(frame.attachments ?? {}).map(([name, point]) => ({ name, kind: 'joint', ...point })));
}

export async function exportEffect(layout, draw, options = {}) {
  const files = await effectFiles(layout, draw, options);
  return zipBuildFiles(files, options.identity, options.signal);
}

export function renderBufferBytes(layout, channels) {
  if (channels === 'audio') return 0;
  return layout.width * layout.height * 4 + (layout.packing ? textureLimit ** 2 * 4
    : Math.max(0, ...layout.pages.map(({ width, height }) => width * height * 4)));
}

export async function effectFiles(layout, draw, options = {}) {
  const { audio, runtime, timeline, channels = 'both', files: extraFiles = [], signal, progress = () => {}, measureFrame, checkpoint } = options;
  const files = [];
  if (channels !== 'audio') await runCanvasRender(renderBufferBytes(layout, channels), async () => {
    const canvases = new Set();
    const makeCanvas = () => {
      const canvas = document.createElement('canvas');
      canvases.add(canvas);
      return canvas;
    };
    try { await renderPages(layout, draw, { timeline, signal, progress, measureFrame, checkpoint, makeCanvas }, files); }
    finally { for (const canvas of canvases) canvas.width = canvas.height = 0; }
  }, signal);
  signal?.throwIfAborted();
  if (channels !== 'audio') files.push({ name: `${layout.name}.frames.json`, bytes: encoder.encode(JSON.stringify(layout, null, 2)) });
  if (audio) files.push({ name: `${layout.name}.wav`, bytes: new Uint8Array(audio) });
  if (runtime) files.push({ name: `${layout.name}.vfx.json`, bytes: encoder.encode(JSON.stringify(runtime, null, 2)) });
  for (const file of extraFiles) files.push(file);
  const size = files.reduce((sum, file) => sum + file.bytes.length + file.name.length * 2 + 76, 22);
  if (size > 128 * 1024 * 1024) throw new RangeError('출력 ZIP이 너무 큽니다. 해상도나 FPS를 줄여 주세요.');
  return files;
}

async function renderPages(layout, draw, { timeline, signal, progress, measureFrame, checkpoint, makeCanvas }, files) {
  const trim = layout.version === 2;
  const frameCanvas = makeCanvas();
  frameCanvas.width = layout.width;
  frameCanvas.height = layout.height;
  const pixels = (trim || layout.alphaThreshold || layout.matte || layout.measure) && frameCanvas.getContext('2d', { willReadFrequently: true });
  const coverage = [];
  function drawFrame(frame, record = true) {
    signal?.throwIfAborted();
    const started = measureFrame && performance.now();
    draw(frameCanvas, frame.timeMs / 1000);
    if (!pixels) {
      measureFrame?.(performance.now() - started);
      return;
    }
    const image = (trim || layout.alphaThreshold || layout.measure && record) && pixels.getImageData(0, 0, layout.width, layout.height);
    if (layout.alphaThreshold) {
      for (let i = 3; i < image.data.length; i += 4) if (image.data[i] <= layout.alphaThreshold) image.data[i] = 0;
      pixels.putImageData(image, 0, 0);
    }
    if (record && layout.measure) coverage.push(frameCoverage(image.data));
    const bounds = trim ? alphaBounds(image.data, layout.width, layout.height) : undefined;
    if (layout.matte) {
      pixels.save();
      pixels.setTransform(1, 0, 0, 1, 0, 0);
      pixels.globalCompositeOperation = 'destination-over';
      pixels.fillStyle = layout.matte;
      pixels.fillRect(0, 0, layout.width, layout.height);
      pixels.restore();
    }
    measureFrame?.(performance.now() - started);
    return bounds;
  }
  if (layout.packing) {
    for (const [index, frame] of layout.frames.entries()) {
      const bounds = drawFrame(frame);
      if (timeline?.motions?.length) recordMotionPoints(frame, timeline);
      Object.assign(frame, bounds);
      if (index % 8 === 7) await new Promise((resolve) => setTimeout(resolve, 0));
    }
    const packed = layout.packing === 'stable-atlas' ? packStableAtlas(layout) : packAtlas(layout.name, layout.frames, layout.padding);
    layout.pages = packed.map(({ frames, ...page }) => page);
    let completed = 0;
    const sheet = makeCanvas();
    for (const page of packed) {
      sheet.width = page.width;
      sheet.height = page.height;
      const context = sheet.getContext('2d');
      context.imageSmoothingEnabled = false;
      for (const frame of page.frames) {
        drawFrame(frame, false);
        drawPaddedFrame(context, frameCanvas, frame, layout.padding);
        progress(++completed, layout.frames.length);
        if (completed % 8 === 0) await new Promise((resolve) => setTimeout(resolve, 0));
      }
      files.push({ name: page.file, bytes: new Uint8Array(await asPNG(sheet)) });
    }
    if (layout.measure) layout.renderMetrics = summarizeCoverage(coverage);
    return;
  }
  const sheet = makeCanvas();
  const crop = trim && makeCanvas();
  const context = sheet.getContext('2d');
  context.imageSmoothingEnabled = false;
  let completed = 0;
  for (const page of layout.pages) {
    signal?.throwIfAborted();
    const resume = !trim && !layout.measure && page.frameCount === 1 && checkpoint;
    const cached = resume && await checkpoint.get(completed);
    if (cached?.byteLength >= 24) {
      const png = new DataView(cached.buffer, cached.byteOffset, cached.byteLength);
      if (png.getUint32(16) === page.width && png.getUint32(20) === page.height) {
        if (timeline?.motions?.length) recordMotionPoints(layout.frames[completed], timeline);
        files.push({ name: page.file, bytes: cached });
        progress(++completed, layout.frames.length);
        continue;
      }
    }
    sheet.width = page.width;
    sheet.height = page.height;
    let sourceRow = 0;
    let x = 0;
    let y = 0;
    let rowHeight = 0;
    let usedWidth = 0;
    for (const frame of layout.frames.slice(completed, completed + page.frameCount)) {
      signal?.throwIfAborted();
      const bounds = drawFrame(frame);
      if (timeline?.motions?.length) recordMotionPoints(frame, timeline);
      if (trim) {
        if (frame.y !== sourceRow) {
          sourceRow = frame.y;
          y += rowHeight;
          rowHeight = x = 0;
        }
        const { offsetX, offsetY, width, height } = bounds;
        context.drawImage(frameCanvas, offsetX, offsetY, width, height, x, y, width, height);
        Object.assign(frame, bounds, { x, y });
        x += width;
        usedWidth = Math.max(usedWidth, x);
        rowHeight = Math.max(rowHeight, height);
      } else context.drawImage(frameCanvas, frame.x, frame.y);
      progress(++completed, layout.frames.length);
      if (completed % 8 === 0) await new Promise((resolve) => setTimeout(resolve, 0));
    }
    let encoded = sheet;
    if (trim && (usedWidth !== sheet.width || y + rowHeight !== sheet.height)) {
      encoded = crop;
      encoded.width = page.width = usedWidth;
      encoded.height = page.height = y + rowHeight;
      encoded.getContext('2d').drawImage(sheet, 0, 0);
    }
    const bytes = new Uint8Array(await asPNG(encoded));
    if (resume) await checkpoint.put(completed - 1, bytes);
    files.push({ name: page.file, bytes });
  }
  if (layout.measure) layout.renderMetrics = summarizeCoverage(coverage);
}

function drawPaddedFrame(context, source, { x, y, width, height, offsetX, offsetY }, padding) {
  context.drawImage(source, offsetX, offsetY, width, height, x, y, width, height);
  if (!padding) return;
  const columns = [[offsetX, 1, x - padding, padding], [offsetX, width, x, width],
    [offsetX + width - 1, 1, x + width, padding]];
  const rows = [[offsetY, 1, y - padding, padding], [offsetY, height, y, height],
    [offsetY + height - 1, 1, y + height, padding]];
  for (const [rowIndex, [sy, sh, dy, dh]] of rows.entries()) {
    for (const [columnIndex, [sx, sw, dx, dw]] of columns.entries()) {
      if (rowIndex !== 1 || columnIndex !== 1) context.drawImage(source, sx, sy, sw, sh, dx, dy, dw, dh);
    }
  }
}
