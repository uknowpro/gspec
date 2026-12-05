const { readFile } = require('node:fs/promises');
const { dirname, resolve } = require('node:path');

async function readBatch(path) {
  if (!path) throw new Error('Usage: GSpec --batch-export jobs.json');
  const plan = JSON.parse(await readFile(path, 'utf8'));
  if (!plan || typeof plan.project !== 'string' || !plan.project || !Array.isArray(plan.jobs)
    || !plan.jobs.length || plan.jobs.length > 100) throw new Error('Specify a project and 1–100 export jobs.');
  if (plan.jobs.some((job) => !job || typeof job.file !== 'string' || !job.file.endsWith('.gspec'))) {
    throw new Error('Each job needs a project-relative .gspec file.');
  }
  return { project: resolve(dirname(resolve(path)), plan.project), jobs: plan.jobs };
}

async function exportBatch(window, jobs) {
  let failed = 0;
  for (const job of jobs) {
    const argument = JSON.stringify(job);
    const result = await window.webContents.executeJavaScript(`window.gspecExportJob(${argument})`);
    if (result.error) {
      console.error(JSON.stringify({ file: job.file, error: result.error }));
      failed++;
    } else console.log(JSON.stringify({ file: job.file, output: result.output }));
  }
  return failed ? 1 : 0;
}

module.exports = { readBatch, exportBatch };
