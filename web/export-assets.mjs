import { motionPoint } from '../runtime/motion.mjs';
import { activeMotionTime } from '../runtime/motion-state.mjs';
import { impactAt } from '../runtime/timeline.mjs';

const textureLimit = 4096;
const maxFrames = 5000;
const maxPixels = 128_000_000;
const encoder = new TextEncoder();

export function layoutFrames({ name, width, height, fps, duration, mode, pivot }) {
  if (![width, height, fps].every(Number.isInteger) || width < 16 || height < 16 || width > 2048
    || height > 2048 || fps < 1 || fps > 120 || !Number.isFinite(duration) || duration <= 0) {
    throw new RangeError('해상도 16–2048, FPS 1–120, 양수인 재생 시간이 필요합니다.');
  }
  if (!['sheet', 'strip', 'frames'].includes(mode) || !/^[a-z][\w-]*$/i.test(name)) {
    throw new TypeError('지원하지 않는 출력 이름 또는 포맷입니다.');
  }
  const count = Math.max(1, Math.ceil(duration * fps - 1e-9));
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
      const time = frame / fps;
      frames.push({
        file, x: index % columns * width, y: Math.floor(index / columns) * height, width, height,
        timeMs: Number((time * 1000).toFixed(3)),
        durationMs: Number((Math.min(1 / fps, duration - time) * 1000).toFixed(3)),
      });
    }
  }
  return { version: 1, name, fps, width, height, pivot, pages, frames };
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

function asPNG(canvas) {
  return new Promise((resolve, reject) => canvas.toBlob((blob) => {
    if (blob) resolve(blob.arrayBuffer());
    else reject(new Error('PNG 파일을 생성할 수 없습니다.'));
  }, 'image/png'));
}

function recordMotionPoints(frame, plan) {
  const { time } = impactAt(plan, frame.timeMs);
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
}

export async function exportEffect(layout, draw, options = {}) {
  const { audio, runtime, timeline, files: extraFiles = [], signal, progress = () => {} } = options;
  const frameCanvas = document.createElement('canvas');
  frameCanvas.width = layout.width;
  frameCanvas.height = layout.height;
  const sheet = document.createElement('canvas');
  const context = sheet.getContext('2d');
  context.imageSmoothingEnabled = false;
  const files = [];
  let completed = 0;
  for (const page of layout.pages) {
    signal?.throwIfAborted();
    sheet.width = page.width;
    sheet.height = page.height;
    for (const frame of layout.frames.slice(completed, completed + page.frameCount)) {
      signal?.throwIfAborted();
      draw(frameCanvas, frame.timeMs / 1000);
      if (timeline?.motions?.length) recordMotionPoints(frame, timeline);
      context.drawImage(frameCanvas, frame.x, frame.y);
      progress(++completed, layout.frames.length);
      if (completed % 8 === 0) await new Promise((resolve) => setTimeout(resolve, 0));
    }
    files.push({ name: page.file, bytes: new Uint8Array(await asPNG(sheet)) });
  }
  signal?.throwIfAborted();
  files.push({ name: `${layout.name}.frames.json`, bytes: encoder.encode(JSON.stringify(layout, null, 2)) });
  if (audio) files.push({ name: `${layout.name}.wav`, bytes: new Uint8Array(audio) });
  if (runtime) files.push({ name: `${layout.name}.vfx.json`, bytes: encoder.encode(JSON.stringify(runtime, null, 2)) });
  for (const file of extraFiles) files.push(file);
  const size = files.reduce((sum, file) => sum + file.bytes.length + file.name.length * 2 + 76, 22);
  if (size > 128 * 1024 * 1024) throw new RangeError('출력 ZIP이 너무 큽니다. 해상도나 FPS를 줄여 주세요.');
  return zipFiles(files);
}
