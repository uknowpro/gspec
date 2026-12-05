const { spawn } = require('node:child_process');
const { createInterface } = require('node:readline');

function checkedOrigin(value) {
  const url = new URL(value);
  if (url.protocol !== 'http:' || url.hostname !== '127.0.0.1' || !url.port ||
      url.username || url.password || url.pathname !== '/' || url.search || url.hash) {
    throw new Error('The editor host returned an invalid local address.');
  }
  return url.origin;
}

async function startBackend(binary, project) {
  const args = ['serve', '--port', '0', '--no-open', '--watch-stdin'];
  if (project) args.push('--project', project);
  const child = spawn(binary, args, { stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
  let diagnostic = '';
  child.stderr.setEncoding('utf8');
  child.stderr.on('data', (chunk) => { diagnostic = (diagnostic + chunk).slice(-2000); });
  child.stdin.on('error', () => {});
  const output = createInterface({ input: child.stdout });

  function stop() {
    if (child.exitCode !== null) return;
    child.stdin.end();
    const grace = setTimeout(() => child.kill(), 4000);
    grace.unref();
    child.once('exit', () => clearTimeout(grace));
  }

  try {
    const origin = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Timed out waiting for the editor host.')), 10000);
      const fail = (error) => { clearTimeout(timer); reject(error); };
      child.once('error', fail);
      child.once('exit', (code) => fail(new Error(diagnostic.trim() || `Editor host exited with code ${code}.`)));
      output.once('line', (line) => {
        try {
          const url = checkedOrigin(JSON.parse(line).url);
          clearTimeout(timer);
          resolve(url);
        } catch (error) {
          fail(error);
        }
      });
    });
    return { origin, stop };
  } catch (error) {
    stop();
    throw error;
  } finally {
    output.close();
  }
}

module.exports = { checkedOrigin, startBackend };
