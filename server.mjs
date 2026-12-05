import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';

const files = new Map([
  ['/', ['index.html', 'text/html']],
  ['/styles.css', ['styles.css', 'text/css']],
  ['/app.mjs', ['app.mjs', 'text/javascript']],
  ['/project-ui.mjs', ['project-ui.mjs', 'text/javascript']],
  ['/editor-tools.mjs', ['editor-tools.mjs', 'text/javascript']],
  ['/effect.mjs', ['effect.mjs', 'text/javascript']],
  ['/spec.mjs', ['spec.mjs', 'text/javascript']],
  ['/timeline.mjs', ['timeline.mjs', 'text/javascript']],
  ['/visuals.mjs', ['visuals.mjs', 'text/javascript']],
  ['/audio.mjs', ['audio.mjs', 'text/javascript']],
  ['/export-assets.mjs', ['export-assets.mjs', 'text/javascript']],
  ['/samples.mjs', ['samples.mjs', 'text/javascript']],
  ['/terrain.mjs', ['terrain.mjs', 'text/javascript']],
  ['/cinematic.mjs', ['cinematic.mjs', 'text/javascript']],
  ['/storm.mjs', ['storm.mjs', 'text/javascript']],
  ['/ground_impact.gspec', ['ground_impact.gspec', 'text/plain']],
  ['/violet_rift.gspec', ['violet_rift.gspec', 'text/plain']],
  ['/thunder_domain.gspec', ['thunder_domain.gspec', 'text/plain']],
  ['/arc_circuit.gspec', ['arc_circuit.gspec', 'text/plain']],
  ['/puzzle_chain.gspec', ['puzzle_chain.gspec', 'text/plain']],
  ['/after_the_rain.gspec', ['after_the_rain.gspec', 'text/plain']],
]);

const server = createServer(async (request, response) => {
  const path = (request.url ?? '/').split('?')[0];
  const file = files.get(path);

  if (!file) {
    response.writeHead(404).end();
    return;
  }

  const [filename, type] = file;

  try {
    const contents = await readFile(new URL(filename, import.meta.url));
    response.writeHead(200, { 'Content-Type': `${type}; charset=utf-8`, 'Cache-Control': 'no-store' });
    response.end(contents);
  } catch (error) {
    console.error(error.message);
    response.writeHead(500).end();
  }
});

const port = Number(process.env.GSPEC_PORT ?? 4173);
server.listen(port, '127.0.0.1', () => {
  console.log(`GSpec · http://127.0.0.1:${server.address().port}`);
});
