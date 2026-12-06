export function scorePreview(element, seek) {
  const output = element.querySelector('output');
  const bars = element.querySelector('[data-score-bars]');
  let score;

  function paint(time) {
    if (!score || !element.open) return;
    const beat = score.grid[Math.min(score.grid.length - 1, Math.floor(time * score.bpm * score.meter[1] / 240000 + 1e-8))];
    const section = score.sections.findLast(({ start }) => time >= start);
    if (!beat || !section) return;
    const label = `${score.bpm} BPM · ${score.meter.join('/')} · ${beat.bar}마디 ${beat.beat}박 · ${section.state}`;
    if (output.value !== label) output.value = label;
    const current = bars.querySelector('[aria-current="step"]');
    if (current?.dataset.bar === String(beat.bar)) return;
    current?.removeAttribute('aria-current');
    bars.querySelector(`[data-bar="${beat.bar}"]`)?.setAttribute('aria-current', 'step');
  }

  return {
    paint,
    update(next, time) {
      if (next !== score) {
        score = next;
        element.hidden = !score;
        const buttons = (score?.grid ?? []).filter(({ beat }) => beat === 1).map(({ bar, timeMs }) => {
          const button = document.createElement('button');
          button.type = 'button';
          button.className = 'button subtle compact';
          button.dataset.bar = String(bar);
          button.textContent = `${bar}마디`;
          button.addEventListener('click', () => seek(timeMs / 1000));
          return button;
        });
        bars.replaceChildren(...buttons);
      }
      paint(time);
    },
  };
}
