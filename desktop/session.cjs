const { randomUUID } = require('node:crypto');
const { readFileSync, statSync, writeFileSync, renameSync, rmSync } = require('node:fs');
const { isAbsolute, join } = require('node:path');

function restoreProject(profile) {
  try {
    const { project } = JSON.parse(readFileSync(join(profile, 'desktop-session.json'), 'utf8'));
    if (typeof project === 'string' && isAbsolute(project) && statSync(project).isDirectory()) return project;
  } catch (error) {
    if (!['ENOENT', 'ENOTDIR'].includes(error.code)) console.warn(error.message);
  }
}

function rememberProject(profile, project) {
  const path = join(profile, 'desktop-session.json');
  const temporary = `${path}.${randomUUID()}.tmp`;
  try {
    writeFileSync(temporary, JSON.stringify({ project }), { encoding: 'utf8', flag: 'wx' });
    renameSync(temporary, path);
  } catch (error) {
    console.warn(error.message);
    try { rmSync(temporary, { force: true }); }
    catch (cleanupError) { console.warn(cleanupError.message); }
  }
}

module.exports = { restoreProject, rememberProject };
