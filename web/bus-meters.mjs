import { mixTimelineChannels } from '../runtime/audio.mjs';

export function busMeters(container, groups) {
  const displays = new Map();
  const windowMs = 20;
  let timer;
  let envelopes = new Map();
  for (const option of groups.options) {
    const label = document.createElement('label');
    const meter = document.createElement('meter');
    const value = document.createElement('span');
    meter.max = 1;
    value.textContent = '−∞ dBFS';
    label.append(option.label, meter, value);
    container.append(label);
    displays.set(option.value, { meter, value });
  }

  function update(seconds) {
    const index = Math.floor(seconds * 1000 / windowMs);
    for (const [group, { meter, value }] of displays) {
      const peak = envelopes.get(group)?.[index] ?? 0;
      const text = peak ? `${(20 * Math.log10(peak)).toFixed(1)} dBFS` : '−∞ dBFS';
      if (meter.value !== peak) meter.value = peak;
      if (value.textContent !== text) value.textContent = text;
    }
  }

  return {
    update,
    plan(timeline, rate, assets, position) {
      clearTimeout(timer);
      envelopes = new Map();
      update(position());
      if (!timeline) return;
      const build = () => {
        const width = Math.ceil(rate * windowMs / 1000);
        for (const group of displays.keys()) {
          if (!timeline.events.some(({ audioGroup }) => audioGroup === group)) continue;
          const { left, right } = mixTimelineChannels(timeline, rate, assets, { group });
          const peaks = new Float32Array(Math.ceil(left.length / width));
          for (let index = 0; index < left.length; index++) {
            const block = Math.floor(index / width);
            peaks[block] = Math.max(peaks[block], Math.abs(left[index]), Math.abs(right?.[index] ?? 0));
          }
          envelopes.set(group, peaks);
        }
        update(position());
      };
      timer = setTimeout(build, 140);
    },
  };
}
