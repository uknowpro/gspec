export async function vorbisEncoder(signal) {
  const reply = await fetch('/api/audio/vorbis', { signal });
  const status = reply.ok && await reply.json();
  return status?.encoder;
}

export async function encodeVorbis(wav, signal) {
  const reply = await fetch('/api/audio/vorbis', { method: 'POST', signal, body: wav,
    headers: { 'Content-Type': 'audio/wav', 'X-GSpec-Audio': 'vorbis' } });
  if (!reply.ok) throw new Error((await reply.text()).trim());
  return new Uint8Array(await reply.arrayBuffer());
}
