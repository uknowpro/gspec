function endpoint(resource, path) {
  const url = new URL(`/api/project/${resource}`, window.location.origin);
  url.searchParams.set('path', path);
  return url;
}

async function request(url, options) {
  const response = await fetch(url, options);
  if (!response.ok) {
    const error = new Error((await response.text()).trim() || `HTTP ${response.status}`);
    error.status = response.status;
    throw error;
  }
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
  let codeName = '';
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
    const unsaved = dirty();
    document.body.dataset.unsaved = String(unsaved);
    const state = document.getElementById('save-state');
    const text = unsaved ? '저장하지 않은 변경' : activePath ? '저장됨' : project ? '내장 예제' : '변경 없음';
    if (state.value !== text) state.value = text;
    const filename = document.getElementById('filename');
    filename.textContent = activePath || codeName || 'effect.gspec';
    filename.title = filename.textContent;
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
      await loadSource(savedSource);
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
      window.dispatchEvent(new Event('gspec:document-saved'));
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
    if (dialog.open) return;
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
    if (!dirty()) return;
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
      markDirty();
    },
    updateFilename(value) {
      codeName = value;
      markDirty();
    },
    workspaceKey() {
      return project?.workspace ?? 'portable';
    },
    documentKey() {
      return activePath ? `file:${activePath}` : `sample:${samplePath}`;
    },
    savedPath() {
      return dirty() ? '' : activePath;
    },
    exampleName() {
      return activePath ? '' : samplePath.split('/').at(-1).replace(/\.gspec$/, '');
    },
    componentFiles() {
      return project?.files.filter((path) => path.startsWith('components/')) ?? [];
    },
    async readComponent(path) {
      const builtin = path.startsWith('examples/');
      const destination = builtin ? '/' + path : endpoint('file', path);
      return (await request(destination)).text();
    },
    async renameLinkedSources(text, rewrite) {
      if (!activePath || !project) return false;
      if (busy) throw new Error('현재 프로젝트 작업을 마친 뒤 다시 시도하세요.');
      busy = true;
      const wasDisabled = source.disabled;
      source.disabled = selector.disabled = true;
      try {
        const edits = [{ path: activePath, revision, source: text }];
        const paths = project.files.filter((path) => path !== activePath);
        for (let start = 0; start < paths.length; start += 16) {
          const batch = await Promise.all(paths.slice(start, start + 16).map(async (path) => {
            const response = await request(endpoint('file', path));
            const original = await response.text();
            const updated = rewrite(original, activePath);
            return updated === original ? null : { path, revision: response.headers.get('ETag'), source: updated };
          }));
          edits.push(...batch.filter(Boolean));
        }
        if (edits.length === 1) return false;
        if (!window.confirm('다음 파일의 참조도 함께 변경해 저장할까요?\n\n' + edits.map(({ path }) => path).join('\n'))) return null;
        const response = await request('/api/project/source-edits', {
          method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(edits),
        });
        revision = (await response.json())[activePath];
        savedSource = text;
        await loadSource(text);
        markDirty();
        announce(`${edits.length}개 파일의 이름과 참조를 저장했습니다.`);
        return true;
      } finally {
        busy = false;
        source.disabled = wasDisabled;
        selector.disabled = false;
      }
    },
    async restoreDocument(key, fallback) {
      if (typeof key !== 'string') return;
      if (key.startsWith('file:') && project?.files.includes(key.slice(5))) await load(key.slice(5));
      else if (key.startsWith('sample:') && key.slice(7) !== samplePath && fallback(key.slice(7))) await load('', key.slice(7));
    },
    saveCopy(filename) {
      if (!project) return false;
      openSaveAs(filename);
      return true;
    },
    markDownloaded(text) {
      savedSource = text;
      markDirty();
    },
    outputPath(filename) {
      return project ? `${project.output}/${filename}` : undefined;
    },
    openExample(path) {
      return load('', path);
    },
    openProjectFile(path) {
      return project?.files.includes(path) ? load(path) : false;
    },
    fileSpelling(path) {
      return project?.files.find((name) => name.toLowerCase() === path.toLowerCase());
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
    async saveBundle(filename, data, signal, keepExisting) {
      if (!project) return false;
      await request(endpoint('output', filename), { method: 'PUT', body: data, signal,
        headers: { 'Content-Type': 'application/zip', ...(keepExisting && { 'If-None-Match': '*' }) } });
      announce(`저장됨 · ${project.output}/${filename}`);
      return true;
    },
    async hasBuild(filename, fingerprint, signal) {
      if (!project) return false;
      const response = await fetch(endpoint('output', filename), { method: 'HEAD', signal });
      return response.ok && response.headers.get('ETag') === `"${fingerprint}"`;
    },
  };
}
