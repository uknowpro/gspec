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

function writeProfileJSON(profile, file, data) {
  const path = join(profile, file);
  const temporary = `${path}.${randomUUID()}.tmp`;
  try {
    writeFileSync(temporary, JSON.stringify(data), { encoding: 'utf8', flag: 'wx' });
    renameSync(temporary, path);
    return true;
  } catch (error) {
    console.warn(error.message);
    try { rmSync(temporary, { force: true }); }
    catch (cleanupError) { console.warn(cleanupError.message); }
    return false;
  }
}

function rememberProject(profile, project) {
  return writeProfileJSON(profile, 'desktop-session.json', { project });
}

module.exports = { restoreProject, rememberProject, writeProfileJSON };
