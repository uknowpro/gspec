import { mixTimelineChannels } from '../runtime/audio.mjs';
import { mixedBusStats, stereoFoldReport } from '../runtime/audio-processing.mjs';

export function busMeters(container, groups, report) {
  const displays = new Map();
  const windowMs = 20;
  let timer;
  let envelopes = new Map();
  let metrics = new Map();
  const db = (amplitude) => amplitude ? (20 * Math.log10(amplitude)).toFixed(1) : '−∞';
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
      const stats = metrics.get(group);
      const text = `${db(peak)} dBFS${stats ? ` · 최고 ${db(stats.peak)} · RMS ${db(stats.rms)}` : ''}`;
      if (meter.value !== peak) meter.value = peak;
      if (value.textContent !== text) value.textContent = text;
      value.title = stats?.limitedFrames ? `한도 적용 ${stats.limitedMs.toFixed(1)}ms · 적용 전 ${db(stats.before)} dBFS` : '';
    }
  }

  return {
    update,
    plan(timeline, rate, assets, position) {
      clearTimeout(timer);
      envelopes = new Map();
      metrics = new Map();
      report.value = '';
      update(position());
      if (!timeline) return;
      const build = () => {
        let mix;
        try { mix = mixTimelineChannels(timeline, rate, assets, { includeGroupStems: true }); }
        catch (error) { report.value = error.message; return; }
        for (const [group, track] of mix.groupStems) {
          const { left, right } = track;
          const width = Math.ceil(rate * windowMs / 1000);
          const peaks = new Float32Array(Math.ceil(left.length / width));
          for (let index = 0; index < left.length; index++) {
            const block = Math.floor(index / width);
            peaks[block] = Math.max(peaks[block], Math.abs(left[index]), Math.abs(right?.[index] ?? 0));
          }
          envelopes.set(group, peaks);
          metrics.set(group, mixedBusStats(track, mix.busLevels[group], rate));
        }
        const mono = stereoFoldReport(mix.left, mix.right);
        const limited = Object.entries(mix.busLevels ?? {}).filter(([, stats]) => stats.limitedFrames).map(([group]) => group);
        if (mix.left.length) report.value = [mix.right && `모노 에너지 ${Math.round(mono.retainedEnergy * 100)}%`, mono.cancellation && '위상 상쇄 주의',
          limited.length && `한도 적용 ${limited.join(', ')}`, mix.dropped && `발음 한도 제외 ${mix.dropped}개`].filter(Boolean).join(' · ');
        update(position());
      };
      timer = setTimeout(build, 140);
    },
  };
}
