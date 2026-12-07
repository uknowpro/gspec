import { progressMask, slices, widgetLabel } from '../runtime/ui-skin.mjs';

export function paintUISkin(canvas, widget, images, scratch, options) {
  const context = canvas.getContext('2d');
  const width = canvas.width, height = canvas.height;
  const scale = options.uiScale ?? 1;
  context.imageSmoothingEnabled = false;
  context.fillStyle = '#101E2A';
  context.fillRect(0, 0, width, height);
  function paint(name, x, y, w, h) {
    const source = images.image(name);
    const { border } = source.metadata;
    if (!border || !Object.values(border).some(Boolean)) {
      context.drawImage(source.canvas, x, y, w, h);
      return;
    }
    for (const { source: region, destination: [dx, dy, dw, dh] } of slices(source.canvas.width, source.canvas.height, border, w, h, scale)) {
      context.drawImage(source.canvas, ...region, x + dx, y + dy, dw, dh);
    }
  }
  if (widget.kind === 'icon') {
    const sizes = [16, 24, 32, 48];
    const margin = width / sizes.length;
    for (const [index, size] of sizes.entries()) {
      const side = Math.min(margin - 8, size * scale);
      const x = Math.round(margin * (index + 0.5) - side / 2);
      const y = Math.round(height / 2 - side / 2 - 8);
      paint(widget.sprite, x, y, side, side);
      context.fillStyle = '#DDE6E9';
      context.font = '11px sans-serif';
      context.textAlign = 'center';
      context.fillText(`${size}px`, x + side / 2, y + side + 17);
    }
    return;
  }
  const w = Math.min(width - 24, options.uiWidth ?? 192);
  const h = Math.min(height - 24, options.uiHeight ?? 75);
  const x = Math.round((width - w) / 2), y = Math.round((height - h) / 2);
  if (widget.kind === 'button') {
    paint(widget.states[options.uiState] ?? widget.states.normal, x, y, w, h);
  } else if (widget.kind === 'panel') {
    paint(widget.sprite, x, y, w, h);
  } else {
    const side = Math.min(w, h);
    const gauge = widget.shape === 'ring'
      ? { x: Math.round((width - side) / 2), y: Math.round((height - side) / 2), width: side, height: side }
      : { x, y, width: w, height: h };
    paint(widget.track, gauge.x, gauge.y, gauge.width, gauge.height);
    scratch.width = gauge.width;
    scratch.height = gauge.height;
    const painter = scratch.getContext('2d');
    const progress = options.uiProgress ?? widget.progress;
    painter.putImageData(new ImageData(progressMask(gauge.width, gauge.height, widget.shape, progress, widget.thickness * scale),
      gauge.width, gauge.height), 0, 0);
    painter.globalCompositeOperation = 'source-in';
    painter.imageSmoothingEnabled = false;
    painter.drawImage(images.image(widget.fill).canvas, 0, 0, gauge.width, gauge.height);
    context.drawImage(scratch, gauge.x, gauge.y);
  }
  const text = widgetLabel(widget, options.uiLocale);
  if (text) {
    const available = Math.max(1, w - 16 * scale);
    let size = Math.min(h * 0.4, 16 * scale);
    context.save();
    context.font = `${size}px system-ui`;
    size = Math.min(size, size * available / Math.max(1, context.measureText(text).width));
    context.font = `${size}px system-ui`;
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.direction = /^(ar|fa|he|ur)(-|$)/.test(options.uiLocale) ? 'rtl' : 'ltr';
    context.lineWidth = 2;
    context.strokeStyle = '#101E2A';
    context.fillStyle = '#FFFFFF';
    context.strokeText(text, x + w / 2, y + h / 2, available);
    context.fillText(text, x + w / 2, y + h / 2, available);
    context.restore();
  }
}
