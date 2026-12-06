const { readFile } = require('node:fs/promises');
const { dirname, resolve } = require('node:path');
const profileName = /^[a-z][a-z0-9_-]{0,47}$/;
const profileFields = new Set(['width', 'height', 'fps', 'mode', 'wavFormat', 'vorbis', 'textureFormat', 'textureQuality',
  'stems', 'bakeCamera', 'outputDir', 'includeSources', 'incremental', 'groupStems']);

async function readBatch(path) {
  if (!path) throw new Error('Usage: GSpec --batch-export jobs.json');
  const plan = JSON.parse(await readFile(path, 'utf8'));
  if (!plan || typeof plan.project !== 'string' || !plan.project || !Array.isArray(plan.jobs)
    || !plan.jobs.length || plan.jobs.length > 100) throw new Error('Specify a project and 1–100 export jobs.');
  if (plan.jobs.some((job) => !job || typeof job.file !== 'string' || !job.file.endsWith('.gspec'))) {
    throw new Error('Each job needs a project-relative .gspec file.');
  }
  const profiles = plan.profiles ?? {};
  if (!profiles || typeof profiles !== 'object' || Array.isArray(profiles) || Object.keys(profiles).length > 32 ||
    Object.entries(profiles).some(([name, profile]) => !profileName.test(name) || !profile || Array.isArray(profile) ||
      typeof profile !== 'object' || Object.keys(profile).some((key) => !profileFields.has(key)))) throw new Error('Invalid build profiles.');
  const jobs = plan.jobs.map((item) => {
    if (item.profile !== undefined && !Object.hasOwn(profiles, item.profile)) throw new Error('Unknown build profile: ' + item.profile);
    const job = { ...profiles[item.profile], ...item };
    if (job.outputDir && !/^[a-z][a-z0-9_-]{0,63}(?:\/[a-z][a-z0-9_-]{0,63})*$/i.test(job.outputDir)) throw new Error('Invalid build output folder.');
    return job;
  });
  return { project: resolve(dirname(resolve(path)), plan.project), jobs };
}

async function exportBatch(window, jobs) {
  let failed = 0;
  for (const [index, job] of jobs.entries()) {
    const argument = JSON.stringify(job);
    const result = await window.webContents.executeJavaScript(`window.gspecExportJob(${argument})`);
    if (result.error) {
      console.error(JSON.stringify({ job: index + 1, total: jobs.length, file: job.file, profile: job.profile, ...result }));
      failed++;
    } else console.log(JSON.stringify({ job: index + 1, total: jobs.length, file: job.file, profile: job.profile, ...result }));
  }
  return failed ? 1 : 0;
}

module.exports = { readBatch, exportBatch };
