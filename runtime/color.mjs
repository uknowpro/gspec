export function mixColor(from, to, progress) {
  const result = [1, 3, 5].map((channel) => {
    const start = Number.parseInt(from.slice(channel, channel + 2), 16);
    const end = Number.parseInt(to.slice(channel, channel + 2), 16);
    return Math.round(start + (end - start) * progress);
  });
  return 'rgb(' + result.join(' ') + ')';
}
