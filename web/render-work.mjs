const canvasCapacity = 160 * 1024 * 1024;

export function createRenderQueue(limit = canvasCapacity) {
  const pending = [];
  let used = 0;
  let peak = 0;
  function pump() {
    while (pending.length && used + pending[0].bytes <= limit) {
      const { bytes, run, signal, abort, resolve, reject } = pending.shift();
      signal?.removeEventListener('abort', abort);
      used += bytes;
      peak = Math.max(peak, used);
      Promise.resolve().then(() => { signal?.throwIfAborted(); return run(); }).finally(() => {
        used -= bytes;
        pump();
      }).then(resolve, reject);
    }
  }
  return {
    stats: () => ({ used, peak, limit, pending: pending.length }),
    render(bytes, run, signal) {
      if (!Number.isSafeInteger(bytes) || bytes < 0 || bytes > limit) return Promise.reject(new RangeError('The render exceeds the memory budget.'));
      return new Promise((resolve, reject) => {
        signal?.throwIfAborted();
        const job = { bytes, run, resolve, reject, signal };
        job.abort = () => { pending.splice(pending.indexOf(job), 1); reject(signal.reason); pump(); };
        signal?.addEventListener('abort', job.abort, { once: true });
        pending.push(job);
        pump();
      });
    },
  };
}

const renderQueue = createRenderQueue();
export function runCanvasRender(bytes, run, signal) {
  const work = () => renderQueue.render(bytes, run, signal);
  return globalThis.navigator?.locks ? navigator.locks.request('gspec-canvas-export', { signal }, work) : work();
}

export function frameCheckpoint(fingerprint, signal, fetcher = fetch) {
  const path = (index) => `/api/project/frame-checkpoint?build=${fingerprint}&frame=${index}`;
  let active = true;
  const request = async (index, options) => {
    if (!active) return undefined;
    try {
      const response = await fetcher(path(index), { ...options, signal, cache: 'no-store' });
      if ([405, 413, 503].includes(response.status) || response.redirected) active = false;
      if (!response.ok || response.headers.get('Content-Type') !== 'image/png') return undefined;
      return new Uint8Array(await response.arrayBuffer());
    } catch { signal?.throwIfAborted(); return undefined; }
  };
  return { get: (index) => request(index), put: (index, bytes) => request(index, { method: 'PUT', body: bytes }) };
}
