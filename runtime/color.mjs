function mixedChannels(from, to, progress) {
  return [1, 3, 5].map((channel) => {
    const start = Number.parseInt(from.slice(channel, channel + 2), 16);
    const end = Number.parseInt(to.slice(channel, channel + 2), 16);
    return Math.round(start + (end - start) * progress);
  });
}

export function mixColor(from, to, progress) {
  return 'rgb(' + mixedChannels(from, to, progress).join(' ') + ')';
}

export function mixHexColor(from, to, progress) {
  return '#' + mixedChannels(from, to, progress).map((value) => value.toString(16).padStart(2, '0')).join('').toUpperCase();
}
