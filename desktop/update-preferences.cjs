const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { writeProfileJSON } = require('./session.cjs');

const preferencesFile = 'update-preferences.json';
const checkInterval = 24 * 60 * 60 * 1000;

function readUpdatePreferences(profile) {
  let saved;
  try { saved = JSON.parse(readFileSync(join(profile, preferencesFile), 'utf8')); }
  catch (error) { if (error.code !== 'ENOENT') console.warn(error.message); }
  return {
    autoCheck: saved?.autoCheck !== false,
    autoDownload: saved?.autoDownload === true,
    lastCheck: Number.isSafeInteger(saved?.lastCheck) && saved.lastCheck > 0 ? saved.lastCheck : 0,
    release: saved?.release ?? null,
  };
}

function updateCheckDue(preferences, now = Date.now()) {
  return preferences.autoCheck && (preferences.lastCheck > now || now - preferences.lastCheck >= checkInterval);
}

function saveUpdatePreferences(profile, preferences) {
  return writeProfileJSON(profile, preferencesFile, preferences);
}

module.exports = { readUpdatePreferences, saveUpdatePreferences, updateCheckDue };
