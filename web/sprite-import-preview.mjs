import { decodeSpritePages } from './sprite-project.mjs';

export async function drawImportPreview(canvas, data, isCurrent) {
  const { clip, images } = await decodeSpritePages(data);
  try {
    if (!isCurrent()) return;
    const context = canvas.getContext('2d');
    const { width, height } = canvas;
    context.clearRect(0, 0, width, height);
    const frames = [clip.frames[0], clip.frames.at(-1)];
    const box = width / frames.length;
    for (const [index, frame] of frames.entries()) {
      const left = index * box;
      for (let y = 0; y < height; y += 10) for (let x = 0; x < box; x += 10) {
        context.fillStyle = ((x + y) / 10) % 2 ? '#343243' : '#262531';
        context.fillRect(left + x, y, 10, 10);
      }
      const scale = Math.min((box - 20) / frame.width, (height - 34) / frame.height);
      const x = left + (box - frame.width * scale) / 2;
      const y = (height - frame.height * scale) / 2;
      context.save();
      context.translate(x + (frame.flipX ? frame.width * scale : 0), y);
      context.scale(frame.flipX ? -1 : 1, 1);
      context.imageSmoothingEnabled = false;
      context.drawImage(images[frame.page], frame.x, frame.y, frame.width, frame.height, 0, 0, frame.width * scale, frame.height * scale);
      context.restore();
      const px = x + (frame.flipX ? frame.width - frame.pivot[0] : frame.pivot[0]) * scale;
      const py = y + frame.pivot[1] * scale;
      context.strokeStyle = '#fff2aa';
      context.lineWidth = 2;
      context.beginPath();
      context.moveTo(px - 7, py);
      context.lineTo(px + 7, py);
      context.moveTo(px, py - 7);
      context.lineTo(px, py + 7);
      context.stroke();
      context.fillStyle = '#fff';
      context.font = '20px system-ui';
      context.fillText(index === 0 ? '첫 프레임' : '마지막 프레임', left + 10, 25);
    }
    const describe = ({ width, height, pivot }) => `${width}×${height}px · 피벗 ${pivot.join(', ')}`;
    return `${clip.frames.length}프레임 · ${Math.round(clip.duration)}ms\n첫 프레임  ${describe(frames[0])}\n마지막 프레임  ${describe(frames[1])}`;
  } finally {
    images.forEach((image) => image.close());
  }
}
