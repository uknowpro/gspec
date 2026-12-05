function endpoint(resource, path) {
  const url = new URL(`/api/project/${resource}`, window.location.origin);
  url.searchParams.set('path', path);
  return url;
}

async function request(url, options) {
  const response = await fetch(url, options);
  if (!response.ok) throw new Error((await response.text()).trim() || `HTTP ${response.status}`);
  return response;
}

export function projectEditor(source, loadSource, defaultSamplePath) {
  const controls = document.getElementById('project-controls');
  const selector = document.getElementById('project-files');
  const status = document.getElementById('project-status');
  const dialog = document.getElementById('project-dialog');
  const field = document.getElementById('project-path');
  let project;
  let samplePath = defaultSamplePath;
  let activePath = '';
  let savedSource = '';
  let revision = '';
  let busy = false;

  function announce(message, error = false) {
    status.textContent = message;
    status.classList.toggle('project-error', error);
  }

  function updateList() {
    const sample = new Option('내장 예제', '');
    selector.replaceChildren(sample, ...project.files.map((path) => new Option(path, path)));
    selector.value = activePath;
  }

  function dirty() {
    return source.value !== savedSource;
  }

  function markDirty() {
    document.body.dataset.unsaved = String(dirty());
  }

  async function load(path, sample = samplePath) {
    if (busy || (dirty() && !window.confirm('저장하지 않은 변경을 닫을까요?'))) {
      selector.value = activePath;
      return false;
    }
    busy = true;
    selector.disabled = true;
    const wasDisabled = source.disabled;
    source.disabled = true;
    try {
      const response = await request(path ? endpoint('file', path) : sample);
      const text = await response.text();
      activePath = path;
      savedSource = text.replace(/\r\n?/g, '\n');
      revision = response.headers.get('ETag') ?? '';
      if (!path) samplePath = sample;
      loadSource(savedSource);
      markDirty();
      announce(path || project?.name || '');
      return true;
    } catch (error) {
      announce(error.message, true);
      return false;
    } finally {
      busy = false;
      selector.disabled = false;
      source.disabled = wasDisabled;
      selector.value = activePath;
    }
  }

  async function save(path) {
    if (busy) return;
    busy = true;
    const text = source.value;
    const headers = { 'Content-Type': 'text/plain; charset=utf-8' };
    if (activePath === path && revision) headers['If-Match'] = revision;
    else headers['If-None-Match'] = '*';
    try {
      const response = await request(endpoint('file', path), { method: 'PUT', headers, body: text });
      activePath = path;
      savedSource = text;
      markDirty();
      revision = response.headers.get('ETag') ?? '';
      if (!project.files.includes(path)) {
        project.files.push(path);
        project.files.sort();
      }
      updateList();
      if (dialog.open) dialog.close();
      announce(`저장됨 · ${path}`);
    } catch (error) {
      if (dialog.open) dialog.close();
      announce(error.message, true);
    } finally {
      busy = false;
    }
  }

  function openSaveAs(filename) {
    field.value = filename;
    dialog.showModal();
    field.select();
  }

  selector.addEventListener('change', () => load(selector.value));
  source.addEventListener('input', () => {
    markDirty();
    if (project) announce(dirty() ? '저장하지 않은 변경' : (activePath || project.name));
  });
  document.getElementById('project-save-as').addEventListener('click', () => openSaveAs(activePath || 'effect.gspec'));
  document.getElementById('project-cancel').addEventListener('click', () => dialog.close());
  dialog.querySelector('form').addEventListener('submit', (event) => {
    event.preventDefault();
    const path = field.value.trim();
    if (path) save(path);
  });
  window.addEventListener('beforeunload', (event) => {
    if (!project || !dirty()) return;
    event.preventDefault();
    event.returnValue = '';
  });

  return {
    hasProject() {
      return Boolean(project);
    },
    async connect() {
      savedSource = source.value;
      markDirty();
      const response = await fetch('/api/project');
      if (response.status === 404) return;
      if (!response.ok) throw new Error(await response.text());
      project = await response.json();
      controls.hidden = false;
      updateList();
      announce(project.name);
    },
    openExample(path) {
      return load('', path);
    },
    resetText() {
      return savedSource;
    },
    saveCode(filename) {
      if (!project) return false;
      if (activePath) save(activePath);
      else openSaveAs(filename);
      return true;
    },
    saveOutput(filename, data, type) {
      if (!project) return false;
      request(endpoint('output', filename), { method: 'PUT', body: data, headers: { 'Content-Type': type } })
        .then(() => announce(`저장됨 · ${project.output}/${filename}`))
        .catch((error) => announce(error.message, true));
      return true;
    },
    async saveBundle(filename, data, signal) {
      if (!project) return false;
      await request(endpoint('output', filename), { method: 'PUT', body: data, signal,
        headers: { 'Content-Type': 'application/zip' } });
      announce(`저장됨 · ${project.output}/${filename}`);
      return true;
    },
  };
}
