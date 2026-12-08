import { reconcileSource } from './editor-workspace.mjs';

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

export function projectEditor(source, loadSource, defaultSamplePath, drafts = {}) {
  const controls = document.getElementById('project-controls');
  const selector = document.getElementById('project-files');
  const status = document.getElementById('project-status');
  const dialog = document.getElementById('project-dialog');
  const field = document.getElementById('project-path');
  const tabs = document.getElementById('project-tabs');
  const search = document.getElementById('project-search');
  const conflict = document.getElementById('project-source-conflict');
  const mergeForm = document.getElementById('project-merge-source');
  const recovery = document.getElementById('project-source-recovery');
  const history = document.getElementById('project-export-history');
  const sessions = new Map();
  let project;
  let samplePath = defaultSamplePath;
  let activePath = '';
  let savedSource = '';
  let codeName = '';
  let revision = '';
  let sourceFormat = { bom: '', newline: '\n' };
  let busy = false;
  let tabState;
  let historyRequest = 0;
  let diskVersion;
  let recoveryVersion;

  async function refreshExportHistory() {
    if (!project || !history.open) return;
    const id = ++historyRequest;
    const output = history.querySelector('output');
    const list = history.querySelector('ol');
    try {
      const entries = await (await request('/api/project/export-history')).json();
      if (id !== historyRequest) return;
      const status = { saved: '저장됨', exists: '기존 파일 유지', failed: '실패' };
      const formatter = new Intl.DateTimeFormat(undefined, { dateStyle: 'short', timeStyle: 'medium' });
      list.replaceChildren(...entries.map((entry) => {
        const item = document.createElement('li');
        const timestamp = document.createElement('time');
        timestamp.dateTime = entry.time;
        timestamp.textContent = formatter.format(new Date(entry.time));
        item.append(`${status[entry.status] ?? entry.status} · ${entry.path}`, timestamp);
        return item;
      }));
      output.value = entries.length ? '' : '내보내기 기록이 없습니다.';
    } catch (error) {
      if (id === historyRequest) output.value = error.message;
    }
  }

  history.addEventListener('toggle', refreshExportHistory);

  function capture() {
    if (!activePath) return;
    sessions.set(activePath, { saved: savedSource, draft: source.value, revision, format: sourceFormat,
      selection: [source.selectionStart, source.selectionEnd, source.selectionDirection],
      top: source.scrollTop, left: source.scrollLeft });
  }

  function renderTabs() {
    tabs.hidden = sessions.size === 0 && !activePath;
    const names = [...new Set([...sessions.keys(), ...(activePath ? [activePath] : [])])];
    const basenames = new Map();
    for (const path of names) {
      const basename = path.split('/').at(-1);
      basenames.set(basename, (basenames.get(basename) ?? 0) + 1);
    }
    const entries = names.map((path) => {
      const state = sessions.get(path);
      const basename = path.split('/').at(-1);
      return { path, label: basenames.get(basename) > 1 ? path : basename,
        unsaved: path === activePath ? dirty() : state.draft !== state.saved };
    });
    const next = JSON.stringify([activePath, entries]);
    if (next === tabState) return;
    tabState = next;
    tabs.replaceChildren(...entries.map(({ path, label, unsaved }) => {
      const row = document.createElement('span');
      const tab = document.createElement('button');
      tab.type = 'button';
      tab.className = 'button subtle compact';
      tab.setAttribute('aria-pressed', String(path === activePath));
      tab.textContent = label + (unsaved ? ' *' : '');
      tab.title = path;
      tab.addEventListener('click', () => { if (path !== activePath) void load(path); });
      const close = document.createElement('button');
      close.type = 'button';
      close.className = 'button subtle compact';
      close.textContent = '×';
      close.setAttribute('aria-label', path + ' 닫기');
      close.addEventListener('click', async () => {
        if (busy || (path === activePath ? dirty() : unsaved) && !window.confirm('이 탭의 저장하지 않은 변경을 닫을까요?')) return;
        if (path === activePath) {
          const other = names.find((name) => name !== path);
          if (!await load(other ?? '', samplePath, { discard: true })) return;
        }
        sessions.delete(path);
        window.dispatchEvent(new CustomEvent('gspec:document-closed', { detail: path }));
        renderTabs();
      });
      row.append(tab, close);
      return row;
    }));
  }

  function announce(message, error = false) {
    status.textContent = message;
    status.classList.toggle('project-error', error);
  }

  function updateList() {
    const sample = new Option('내장 예제', '');
    const terms = search.value.toLowerCase().trim().split(/\s+/).filter(Boolean);
    const files = project.files.filter((path) => path === activePath || terms.every((term) => path.toLowerCase().includes(term)));
    selector.replaceChildren(sample, ...files.map((path) => new Option(path, path)));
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
    renderTabs();
  }

  function renderMerge() {
    if (!diskVersion) return { manual: true, edits: [] };
    const fields = mergeForm.querySelector('[data-merge-fields]');
    const choices = new Map([...fields.querySelectorAll('select')].map(({ dataset, value }) => [dataset.field, value]).filter(([, value]) => value));
    const result = reconcileSource(savedSource, source.value, diskVersion.text, choices);
    fields.replaceChildren(...result.edits.map((edit) => {
      const row = document.createElement('label');
      row.textContent = `${edit.id} · 저장 ${edit.saved ?? '—'} · 편집 ${edit.draft ?? '—'} · 디스크 ${edit.disk ?? '—'}`;
      if (edit.conflict) {
        const select = document.createElement('select');
        select.dataset.field = edit.id;
        select.setAttribute('aria-label', edit.id);
        select.replaceChildren(new Option('병합에 사용할 값 선택', ''), new Option('편집 값', 'draft'), new Option('디스크 값', 'disk'));
        select.value = choices.get(edit.id) ?? '';
        row.append(select);
      }
      return row;
    }));
    mergeForm.querySelector('output').value = result.manual ? '블록 구조를 비교해 편집할 버전을 선택하세요.' : `${result.edits.length}개 속성 변경`;
    mergeForm.querySelector('button').disabled = Boolean(result.manual || result.unresolved);
    return result;
  }

  function showConflict(disk, path, tag, format) {
    diskVersion = { text: disk.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n'), revision: tag, format };
    conflict.hidden = false;
    conflict.querySelector('[data-local-source]').textContent = source.value;
    conflict.querySelector('[data-disk-source]').textContent = diskVersion.text;
    conflict.querySelector('[data-base-source]').textContent = savedSource;
    announce(path + ' · 파일이 외부에서 변경되었습니다.', true);
    renderMerge();
  }

  function showRecovery(path, disk) {
    const record = drafts.read?.(path);
    recovery.hidden = !path || !record || typeof record.saved !== 'string' || typeof record.draft !== 'string' || record.draft === disk;
    if (recovery.hidden) { recoveryVersion = undefined; return; }
    recoveryVersion = { ...record, disk };
    for (const key of ['saved', 'draft', 'disk']) recovery.querySelector(`[data-recovery-${key}]`).textContent = recoveryVersion[key];
  }

  function encodedSource(text) {
    return sourceFormat.bom + text.replaceAll('\n', sourceFormat.newline);
  }

  async function load(path, sample = samplePath, { discard = false } = {}) {
    if (busy || (!activePath && !discard && dirty() && !window.confirm('저장하지 않은 변경을 닫을까요?'))) {
      selector.value = activePath;
      return false;
    }
    busy = true;
    selector.disabled = true;
    const wasDisabled = source.disabled;
    source.disabled = true;
    if (!discard) capture();
    try {
      const response = await request(path ? endpoint('file', path) : sample);
      const raw = new TextDecoder('utf-8', { ignoreBOM: true }).decode(await response.arrayBuffer());
      const bom = raw.startsWith('\uFEFF') ? '\uFEFF' : '';
      const newline = /\r\n|\n|\r/.exec(raw)?.[0] ?? '\n';
      const text = raw.slice(bom.length).replace(/\r\n?/g, '\n');
      const latest = response.headers.get('ETag') ?? '';
      const state = path ? sessions.get(path) : undefined;
      const theirsChanged = state && state.revision !== latest;
      const useDraft = !discard && state && state.draft !== state.saved;
      activePath = path;
      savedSource = useDraft ? state.saved : text;
      revision = useDraft ? state.revision : latest;
      sourceFormat = useDraft ? state.format : { bom, newline };
      if (!path) samplePath = sample;
      conflict.hidden = true;
      await loadSource(useDraft ? state.draft : savedSource, { path, preserveHistory: !discard && (useDraft || state && !theirsChanged) });
      if (state && !discard) {
        source.setSelectionRange(...state.selection);
        source.scrollTop = state.top;
        source.scrollLeft = state.left;
        source.dispatchEvent(new Event('scroll'));
      }
      capture();
      markDirty();
      if (search.value && project) updateList();
      announce(path || project?.name || '');
      if (useDraft && theirsChanged) showConflict(text, path, latest, { bom, newline });
      if (!useDraft) showRecovery(path, text);
      else recovery.hidden = true;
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
      const response = await request(endpoint('file', path), { method: 'PUT', headers, body: encodedSource(text) });
      const copied = path !== activePath;
      if (copied) capture();
      activePath = path;
      savedSource = text;
      revision = response.headers.get('ETag') ?? '';
      conflict.hidden = true;
      recovery.hidden = true;
      drafts.write?.(path, undefined);
      capture();
      markDirty();
      if (!project.files.includes(path)) {
        project.files.push(path);
        project.files.sort();
      }
      updateList();
      window.dispatchEvent(new CustomEvent('gspec:document-saved', { detail: { path, copied } }));
      if (dialog.open) dialog.close();
      announce(`저장됨 · ${path}`);
    } catch (error) {
      if (dialog.open) dialog.close();
      announce(error.message, true);
      if (error.status === 412 && path === activePath) void checkExternalSource(true);
    } finally {
      busy = false;
    }
  }

  async function checkExternalSource(saving = false) {
    if ((!saving && busy) || !activePath) return;
    const path = activePath;
    const expected = revision;
    try {
      const response = await request(endpoint('file', path));
      if (path !== activePath || expected !== revision || response.headers.get('ETag') === revision) return;
      const text = await response.text();
      const format = { bom: text.startsWith('\uFEFF') ? '\uFEFF' : '', newline: /\r\n|\n|\r/.exec(text)?.[0] ?? '\n' };
      if (path === activePath && expected === revision) showConflict(text, path, response.headers.get('ETag') ?? '', format);
    } catch (error) {
      if (path === activePath && error.status === 404) announce(path + ' · 디스크에서 파일을 찾을 수 없습니다.', true);
    }
  }

  function openSaveAs(filename) {
    field.value = filename;
    if (dialog.open) return;
    dialog.showModal();
    field.select();
  }

  selector.addEventListener('change', () => load(selector.value));
  search.addEventListener('input', () => { if (project) updateList(); });
  source.addEventListener('input', () => {
    markDirty();
    if (activePath) drafts.write?.(activePath, dirty() ? { saved: savedSource, draft: source.value, revision } : undefined);
    if (!conflict.hidden) { conflict.querySelector('[data-local-source]').textContent = source.value; renderMerge(); }
    else if (project) announce(dirty() ? '저장하지 않은 변경' : (activePath || project.name));
  });
  mergeForm.addEventListener('change', renderMerge);
  mergeForm.addEventListener('submit', (event) => {
    event.preventDefault();
    const result = renderMerge();
    if (!diskVersion || result.unresolved || result.manual) return;
    savedSource = diskVersion.text;
    revision = diskVersion.revision;
    sourceFormat = diskVersion.format;
    conflict.hidden = true;
    diskVersion = undefined;
    source.value = result.text;
    source.dispatchEvent(new Event('input'));
    capture();
  });
  recovery.querySelector('[data-recovery-apply]').addEventListener('click', () => {
    if (!recoveryVersion || !activePath) return;
    source.value = recoveryVersion[recovery.querySelector('[data-recovery-choice]').value];
    recovery.hidden = true;
    recoveryVersion = undefined;
    source.dispatchEvent(new Event('input'));
    capture();
  });
  document.getElementById('project-save-as').addEventListener('click', () => openSaveAs(activePath || 'effect.gspec'));
  document.getElementById('project-reload-file').addEventListener('click', () => {
    if (!activePath || dirty() && !window.confirm('저장하지 않은 변경을 닫고 디스크 내용을 열까요?')) return;
    void load(activePath, samplePath, { discard: true });
  });
  window.addEventListener('focus', () => { void checkExternalSource(); });
  document.getElementById('project-cancel').addEventListener('click', () => dialog.close());
  dialog.querySelector('form').addEventListener('submit', (event) => {
    event.preventDefault();
    const path = field.value.trim();
    if (path) save(path);
  });
  window.addEventListener('beforeunload', (event) => {
    if (!dirty() && ![...sessions].some(([path, state]) => path !== activePath && state.saved !== state.draft)) return;
    event.preventDefault();
    event.returnValue = '';
  });

  return {
    encodedSource,
    async writeFormatted(text) {
      if (!activePath || dirty() || !revision) throw new Error('The saved source is unavailable.');
      const response = await request(endpoint('file', activePath), { method: 'PUT',
        headers: { 'Content-Type': 'text/plain; charset=utf-8', 'If-Match': revision }, body: encodedSource(text) });
      revision = response.headers.get('ETag') ?? '';
      savedSource = text;
    },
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
        const edits = [{ path: activePath, revision, source: encodedSource(text) }];
        const paths = project.files.filter((path) => path !== activePath);
        for (let start = 0; start < paths.length; start += 16) {
          const batch = await Promise.all(paths.slice(start, start + 16).map(async (path) => {
            const response = await request(endpoint('file', path));
            const original = new TextDecoder('utf-8', { ignoreBOM: true }).decode(await response.arrayBuffer());
            const updated = rewrite(original, activePath);
            const open = sessions.get(path);
            if (updated !== original && open && open.draft !== open.saved) throw new Error(path + '에 저장하지 않은 편집이 있습니다.');
            return updated === original ? null : { path, revision: response.headers.get('ETag'), source: updated };
          }));
          edits.push(...batch.filter(Boolean));
        }
        if (edits.length === 1) return false;
        if (!window.confirm('다음 파일의 참조도 함께 변경해 저장할까요?\n\n' + edits.map(({ path }) => path).join('\n'))) return null;
        const response = await request('/api/project/source-edits', {
          method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(edits),
        });
        const revisions = await response.json();
        revision = revisions[activePath];
        for (const { path, source } of edits) if (path !== activePath && sessions.has(path)) {
          const normalized = source.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
          sessions.set(path, { ...sessions.get(path), saved: normalized, draft: normalized, revision: revisions[path] });
          window.dispatchEvent(new CustomEvent('gspec:document-closed', { detail: path }));
        }
        savedSource = text;
        await loadSource(text, { path: activePath });
        capture();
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
        .catch((error) => announce(error.message, true))
        .finally(refreshExportHistory);
      return true;
    },
    async saveBundle(filename, data, signal, keepExisting) {
      if (!project) return false;
      try {
        await request(endpoint('output', filename), { method: 'PUT', body: data, signal,
          headers: { 'Content-Type': 'application/zip', ...(keepExisting && { 'If-None-Match': '*' }) } });
        announce(`저장됨 · ${project.output}/${filename}`);
        return true;
      } finally {
        void refreshExportHistory();
      }
    },
    async hasBuild(filename, fingerprint, signal) {
      if (!project) return false;
      const response = await fetch(endpoint('output', filename), { method: 'HEAD', signal });
      return response.ok && response.headers.get('ETag') === `"${fingerprint}"`;
    },
  };
}
