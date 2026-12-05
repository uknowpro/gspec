const storageKey = 'gspec.editor.v1';

export async function readPreference() {
  try {
    const data = window.gspecPreferences ? await window.gspecPreferences.read() : localStorage.getItem(storageKey);
    return JSON.parse(data ?? 'null');
  } catch {
    return null;
  }
}

export function writePreference(value) {
  try {
    const data = JSON.stringify(value);
    if (window.gspecPreferences) window.gspecPreferences.write(data);
    else localStorage.setItem(storageKey, data);
  } catch {
    // Editing remains available when workspace settings cannot be written.
  }
}

export function editorPreferences(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return { panels: {}, workspaces: {} };
  const object = (entry) => entry && typeof entry === 'object' && !Array.isArray(entry) ? entry : {};
  return { panels: object(value.panels), workspaces: object(value.workspaces) };
}
