async function verifyEditor(window) {
  console.log('[desktop smoke] editing, importing, and exporting a project');
  window.setContentSize(1280, 800);
  const result = await window.webContents.executeJavaScript(String.raw`
    (async () => {
      const get = (id) => document.getElementById(id);
      const { parseSpec } = await import('/runtime/spec.mjs');
      const currentEffect = () => parseSpec(get('source').value);
      const documentReady = (name) => get('filename').textContent === name && !get('project-files').disabled;
      const waitFor = async (test, description, timeout = 7000) => {
        const deadline = performance.now() + timeout;
        while (!test()) {
          if (performance.now() > deadline) throw new Error('Editor timed out while ' + description + ' · ' + JSON.stringify({
            filename: get('filename').textContent, selected: get('project-files').value, loading: get('project-files').disabled,
            project: get('project-status').textContent, compile: get('status-text').textContent,
          }));
          await new Promise((resolve) => setTimeout(resolve, 35));
        }
      };
      const waitForExport = async (file) => {
        const output = get('export-status');
        try {
          await waitFor(() => {
            const message = output.value;
            if (!get('export-run').disabled && message && !message.startsWith('렌더링 ') && !message.includes(file)) {
              throw new Error(message);
            }
            return message.includes(file);
          }, 'exporting ' + file, 20000);
        } catch (error) {
          throw new Error(error.message + ' · export status: ' + (output.value || '(empty)'));
        }
      };
      const select = (id, value) => {
        if (id === 'example-picker') {
          const more = get('example-more');
          while (!more.hidden && ![...get(id).options].some((option) => option.value === value)) more.click();
        }
        get(id).value = value;
        get(id).dispatchEvent(new Event('change'));
      };
      const changeField = (field, value) => {
        const label = [...get('cue-properties').children].find((row) => row.firstChild.textContent.split(' ')[0] === field);
        const input = label.querySelector('input, select');
        input.value = value;
        input.dispatchEvent(new Event('change'));
      };
      await waitFor(() => !get('play').disabled && !get('project-controls').hidden, 'opening the editor');
      let weatherTimings;
      {
        const { planTimeline } = await import('/runtime/timeline.mjs');
        const { drawCueEffects } = await import('/runtime/visuals.mjs');
        const fx = parseSpec([
          'effect additive_alpha {', '  timeline length=1s',
          '  cue at=0ms visual=glow color=#FF8000 blend=add size=28px layer=-1', '}',
        ].join('\n'));
        const plan = planTimeline(fx, { width: 120, height: 80, origin: { x: 60, y: 40 },
          occluders: [{ x: 60, y: 10, width: 30, height: 60, layer: 0 }] });
        for (const scale of [1, 2]) {
          const canvas = new OffscreenCanvas(120 * scale, 80 * scale);
          drawCueEffects(canvas, plan, 50, { transparent: true });
          const ctx = canvas.getContext('2d');
          const at = (x, y) => [...ctx.getImageData(x * scale, y * scale, 1, 1).data];
          const [red, green, blue, alpha] = at(54, 40);
          if (red <= green || blue || !alpha || at(66, 40).some(Boolean) || at(0, 0).some(Boolean)) {
            throw new Error('Additive color and occlusion must preserve transparent pixels at both export resolutions.');
          }
        }
        const weatherSource = await (await fetch('/examples/stormglass_weather.gspec')).text();
        const weather = parseSpec(weatherSource);
        const canvas = new OffscreenCanvas(360, 200);
        weatherTimings = [74, 242, 420].map((density) => {
          const storm = planTimeline(weather, { origin: { x: 180, y: 100 } }, { population: density });
          const milliseconds = [];
          for (let index = 0; index < 20; index++) {
            const start = performance.now();
            drawCueEffects(canvas, storm, 750 + index * 37, { transparent: true });
            if (index >= 4) milliseconds.push(performance.now() - start);
          }
          milliseconds.sort((a, b) => a - b);
          return { density, p95Ms: Number(milliseconds.at(-1).toFixed(2)) };
        });
      }
      const nativeMenus = await window.gspecWindowMenu.items();
      if (nativeMenus.length) {
        await waitFor(() => !get('window-menu').hidden, 'showing the themed window menu');
        if (!window.navigator.windowControlsOverlay ||
          get('window-menu').querySelectorAll('button').length !== nativeMenus.length ||
          getComputedStyle(get('window-menu')).appRegion !== 'drag') {
          throw new Error('The themed title bar should keep the native controls and menus.');
        }
        const appearance = get('editor-appearance');
        for (const [mode, color, rgb] of [['light', '#edf0f7', 'rgb(237, 240, 247)'], ['contrast', '#0a0a0a', 'rgb(10, 10, 10)'],
          ['dark', '#14141f', 'rgb(20, 20, 31)']]) {
          appearance.value = mode;
          appearance.dispatchEvent(new Event('change'));
          const nativeStyle = await window.gspecWindowMenu.appearance(mode);
          if (!nativeStyle.customChrome || nativeStyle.color !== color ||
            getComputedStyle(document.querySelector('.topbar')).backgroundColor !== rgb)
            throw new Error('The native window and the editor did not use the same ' + mode + ' theme.');
        }
      }
      if (!get('example-picker').querySelector('option[value="flame_breath_spell"]')) {
        throw new Error('Fire Breath is missing from the first page of examples.');
      }
      select('example-category', 'kits');
      if (get('example-picker').options.length !== 9 || !get('example-picker').querySelector('option[value="genre_field_guide"]') ||
          get('example-more').hidden !== true) {
        throw new Error('All eight genre packs should be available without paging.');
      }
      select('example-picker', 'fire_breath_collection');
      const packSelection = document.querySelector('[data-pack-selection]');
      const packExport = document.querySelector('[data-pack-export]');
      await waitFor(() => documentReady('fire_breath_collection.gspec') &&
        packSelection.value === 'sequence:four_casts' && !packExport.disabled, 'opening the Fire Breath collection');
      get('mute').click();
      get('toggle-code').click();
      const packPlay = document.querySelector('[data-pack-play]');
      const shortcut = () => get('source').dispatchEvent(new KeyboardEvent('keydown', {
        key: 'Enter', ctrlKey: true, bubbles: true, cancelable: true,
      }));
      shortcut();
      await waitFor(() => Number(document.querySelector('[data-pack-seek]').value) > 0, 'playing the pack from the editor');
      if (packPlay.textContent !== '정지') throw new Error('The code shortcut did not play the pack.');
      shortcut();
      get('toggle-code').click();
      get('mute').click();
      select('example-category', 'breath');
      select('example-picker', 'flame_breath_spell');
      await waitFor(() => documentReady('flame_breath_spell.gspec') && !get('play').disabled, 'opening Fire Breath');
      select('preset-picker', 'sweeping_breath');
      if (get('preset-picker').value !== 'sweeping_breath' || get('variant-picker').value !== 'sweeping') {
        throw new Error('The Fire Breath sweep preset was not applied.');
      }
      select('example-category', '');
      if (get('go-to-error').getClientRects().length) throw new Error('Successful compile exposes the error shortcut.');
      select('example-picker', 'relay_console');
      await waitFor(() => documentReady('relay_console.gspec') && packSelection.value === 'skin:dashboard', 'previewing the UI skin');
      const uiTest = document.querySelector('[data-pack-ui-test]');
      const uiState = document.querySelector('[data-pack-ui-state]');
      const originalGamepads = navigator.getGamepads;
      const originalFrameRequest = window.requestAnimationFrame;
      const originalFrameCancel = window.cancelAnimationFrame;
      const controllerFrames = new Map();
      let frameId = 0;
      window.requestAnimationFrame = (callback) => {
        if (callback.name !== 'checkGamepad') return originalFrameRequest.call(window, callback);
        controllerFrames.set(--frameId, callback);
        return frameId;
      };
      window.cancelAnimationFrame = (id) => {
        if (id < 0) controllerFrames.delete(id);
        else originalFrameCancel.call(window, id);
      };
      const pollController = () => {
        if (!controllerFrames.size) throw new Error('The focused preview did not schedule gamepad polling.');
        const callbacks = [...controllerFrames.values()];
        controllerFrames.clear();
        callbacks.forEach((next) => next(performance.now()));
      };
      let pressed = false;
      Object.defineProperty(navigator, 'getGamepads', { configurable: true, value: () => [{ buttons: [{ pressed }] }] });
      try {
        await waitFor(() => uiTest.getClientRects().length > 0 && !uiTest.disabled, 'opening the keyboard and controller preview');
        uiTest.focus();
        if (document.activeElement !== uiTest) throw new Error('The preview control did not receive keyboard focus.');
        if (uiState.value !== 'focus' && !document.hasFocus()) uiTest.dispatchEvent(new FocusEvent('focus'));
        if (uiState.value !== 'focus') throw new Error('Keyboard focus did not select the focus sprite.');
        uiTest.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
        if (uiState.value !== 'pressed') throw new Error('The keyboard should select the pressed sprite.');
        uiTest.dispatchEvent(new FocusEvent('focus'));
        pollController();
        pressed = true;
        pollController();
        if (uiState.value !== 'pressed') throw new Error('The controller should select the pressed sprite.');
        pressed = false;
        pollController();
        if (uiState.value !== 'focus') throw new Error('Controller release did not return to the focus sprite.');
      } finally {
        uiTest.blur();
        window.requestAnimationFrame = originalFrameRequest;
        window.cancelAnimationFrame = originalFrameCancel;
        delete navigator.getGamepads;
        if (navigator.getGamepads !== originalGamepads) throw new Error('The controller fixture did not restore the browser API.');
      }
      if (get('project-files').querySelector('option[value="crlf.gspec"]')) {
        select('project-files', 'crlf.gspec');
        await waitFor(() => documentReady('crlf.gspec'), 'opening a CRLF project file');
        if (document.body.dataset.unsaved !== 'false') throw new Error('Opening CRLF source marked it unsaved.');
        const editor = get('source');
        const saved = editor.value;
        editor.value = saved + '\n// unsaved tab draft\n';
        editor.dispatchEvent(new Event('input'));
        editor.setSelectionRange(5, 9);
        if (!get('project-files').querySelector('option[value="tab_second.gspec"]')) throw new Error('The second project fixture is missing.');
        select('project-files', 'tab_second.gspec');
        await waitFor(() => documentReady('tab_second.gspec'), 'opening a second project tab', 12000);
        [...get('project-tabs').querySelectorAll('button')].find((tab) => tab.title === 'crlf.gspec').click();
        await waitFor(() => documentReady('crlf.gspec'), 'returning to the unsaved tab');
        if (!editor.value.includes('// unsaved tab draft') || editor.selectionStart !== 5 || editor.selectionEnd !== 9) {
          throw new Error('Project tabs lost the draft or selection.');
        }
        const url = '/api/project/file?path=crlf.gspec';
        const original = await fetch(url);
        const changed = await fetch(url, { method: 'PUT', headers: { 'If-Match': original.headers.get('ETag') }, body: saved + '\n// disk edit\n' });
        if (!changed.ok) throw new Error('Could not edit the conflict fixture.');
        window.dispatchEvent(new Event('focus'));
        await waitFor(() => !get('project-source-conflict').hidden, 'showing an external edit');
        if (!get('project-source-conflict').querySelector('[data-disk-source]').textContent.includes('// disk edit') ||
            !get('project-source-conflict').querySelector('[data-local-source]').textContent.includes('// unsaved tab draft') ||
            get('project-source-conflict').querySelector('[data-base-source]').textContent !== saved) {
          throw new Error('The conflict view lost one of the source versions.');
        }
        get('project-tabs').querySelector('[aria-label="tab_second.gspec 닫기"]').click();
        get('undo-source').click();
        if (editor.value !== saved) throw new Error('Undo history was lost across tabs.');
        get('project-reload-file').click();
        await waitFor(() => documentReady('crlf.gspec') && editor.value.includes('// disk edit'), 'loading the disk edit');
        const diskEdit = editor.value;
        editor.value = [
          'effect stage_timeline {', '  timeline length=1s fps=24', '  marker name=end at=20f',
          '  cue name=one at=100ms visual=ring', '  cue name=two at=250ms visual=ring',
          '  key cue=one property=size at=100ms value=24px', '}',
        ].join('\n');
        editor.dispatchEvent(new Event('input'));
        const secondCue = get('layer-tracks').querySelector('button[data-cue="1"]');
        secondCue.dispatchEvent(new MouseEvent('click', { bubbles: true, shiftKey: true }));
        const playhead = get('timeline-position');
        playhead.value = '400';
        playhead.dispatchEvent(new Event('change'));
        const requested = playhead.valueAsNumber;
        get('move-cues-to-playhead').click();
        if (currentEffect().cues[0].at !== requested || currentEffect().cues[1].at !== requested + 150 ||
            get('cue-count').value !== '2개 선택' || playhead.valueAsNumber !== requested) {
          throw new Error('Moving to the playhead lost relative timing or selection.');
        }
        const key = get('layer-tracks').querySelector('.cue-key-marker');
        key.setPointerCapture = () => {};
        const width = key.parentElement.getBoundingClientRect().width;
        const pointer = (type, clientX) => key.dispatchEvent(new PointerEvent(type, { pointerId: 11, button: 0, clientX }));
        pointer('pointerdown', width / 2);
        pointer('pointermove', -width);
        pointer('pointerup', -width);
        if (currentEffect().keyframes[0].at !== 0 || get('cue-count').value !== '2개 선택') {
          throw new Error('Dragging a keyframe outside the lane should clamp and preserve the selected cues.');
        }
        const replay = get('replay-scenes');
        replay.elements.label.value = 'stage_timeline_replay';
        replay.requestSubmit(replay.elements.save);
        const frame = get('terrain').toDataURL();
        const replayAt = playhead.valueAsNumber;
        playhead.value = '830';
        playhead.dispatchEvent(new Event('change'));
        replay.requestSubmit(replay.elements.play);
        if (playhead.valueAsNumber !== replayAt || get('terrain').toDataURL() !== frame) {
          throw new Error('A saved replay should return to the same stopped frame.');
        }
        editor.value = diskEdit;
        editor.dispatchEvent(new Event('input'));
      }
      select('example-picker', 'projectile_lab');
      await waitFor(() => documentReady('projectile_lab.gspec') && !get('play').disabled, 'loading the projectile sample');
      if (get('timeline-panel').getBoundingClientRect().bottom > innerHeight || !get('layer-panel').open) {
        throw new Error('Timeline should remain reachable with the inspector open.');
      }
      const reset = get('layer-tracks').querySelector('button[data-cue][title^="reset"]');
      const resetLanes = [...get('layer-tracks').querySelectorAll('.lane-region[data-cue="' + reset.dataset.cue + '"]')];
      if (resetLanes.length !== 2 || !resetLanes.some((lane) => lane.title.includes('시각 · 735'))
        || !resetLanes.some((lane) => lane.title.includes('효과음 · 747'))) throw new Error('A delayed mixed cue needs separate visual and sound tracks.');
      resetLanes.find((lane) => lane.dataset.kind === 'audio').click();
      if (Math.abs(Number(get('scrub').value) - .747) > .001) throw new Error('Sound seek did not use the delayed start.');
      select('preset-picker', 'reinforced');
      if (get('variant-picker').value !== 'steel' || get('preview-inputs').querySelector('input').value !== '64') {
        throw new Error('The equipment preset did not apply its paired variant and strength.');
      }
      get('preset-editor').open = true;
      get('create-preset').elements.name.value = 'yard_kit';
      get('create-preset').requestSubmit();
      const savedPreset = currentEffect().presets.find(({ name }) => name === 'yard_kit');
      if (get('preset-picker').value !== 'yard_kit' || savedPreset?.variant !== 'steel' || savedPreset.inputs.strength !== 64
        || !get('source').value.includes('preset "yard_kit" {')) {
        throw new Error('Saving the equipment preset did not write reusable source settings.');
      }
      get('undo-source').click();
      if (currentEffect().presets.some(({ name }) => name === 'yard_kit')) throw new Error('Saving a preset could not be undone.');
      select('variant-picker', 'base');
      const strength = get('preview-inputs').querySelector('input');
      strength.value = '34';
      strength.dispatchEvent(new Event('change'));
      select('timeline-position', '276');
      select('preview-background', 'light');
      const unoutlined = get('terrain').toDataURL();
      const outline = get('contrast-outline');
      outline.checked = true;
      outline.dispatchEvent(new Event('change'));
      if (get('terrain').toDataURL() === unoutlined) throw new Error('Enabling the contrast outline should change the light preview.');
      outline.checked = false;
      select('preview-background', 'scene');
      const collision = [...get('layer-list').querySelectorAll('button')].find((button) => button.textContent === 'stone_crack');
      collision.click();
      if (get('layer-tracks').querySelector('[aria-pressed="true"]').dataset.cue !== collision.dataset.cue) throw new Error('Layer selection did not reach the timeline.');
      get('cue-to-code').click();
      const source = get('source');
      if (!source.value.slice(source.selectionStart, source.selectionEnd).includes('cue "stone_crack"')) throw new Error('Layer did not open its source line.');
      const preview = get('preview-scroll').getBoundingClientRect();
      const code = source.getBoundingClientRect();
      if (code.height < 155 || code.right - preview.left > 1 || preview.width < 150) {
        throw new Error('The source editor and preview should have usable side-by-side space. ' +
          JSON.stringify({ code: code.toJSON(), preview: preview.toJSON() }));
      }
      get('source-focus').click();
      if (source.getBoundingClientRect().width <= code.width || !get('timeline-panel').getClientRects().length) {
        throw new Error('Code focus should enlarge the editor and leave the timeline reachable.');
      }
      get('source-focus').click();
      get('source-outline-toggle').click();
      const cueBlock = [...get('source-outline-list').querySelectorAll('button')].find((button) => button.getAttribute('aria-label') === 'cue stone_crack');
      cueBlock.click();
      if (!get('source-folded-preview').textContent.includes('cue "stone_crack" { … }')) throw new Error('The outline did not fold the selected cue.');
      get('source-unfold').click();
      get('source-outline-toggle').click();
      get('source-find').click();
      select('source-query', 'cue "');
      get('source-query').dispatchEvent(new Event('input'));
      const firstMatch = source.selectionStart;
      get('source-search').requestSubmit();
      if (source.selectionStart === firstMatch || source.value.slice(source.selectionStart, source.selectionEnd) !== 'cue "') {
        throw new Error('Finding the next occurrence should select the matching source text.');
      }
      get('source-close-search').click();
      const unchanged = source.value;
      source.setSelectionRange(firstMatch, firstMatch);
      for (const shiftKey of [false, true]) {
        source.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', shiftKey, bubbles: true, cancelable: true }));
      }
      if (source.value !== unchanged) throw new Error('Indent and outdent should round-trip the source.');
      get('toggle-code').click();
      select('cue-picker', '0');
      const baseline = JSON.stringify(currentEffect().cues);
      const variantForm = get('create-variant');
      get('variant-create-panel').open = true;
      variantForm.elements.name.value = 'review';
      variantForm.requestSubmit();
      if (get('variant-picker').value !== 'review') throw new Error('Could not create a named variant.');
      select('cue-group', 'visual');
      changeField('color', '#00e1ff');
      select('cue-picker', '2');
      select('cue-group', 'audio');
      changeField('gain', '57');
      get('solo-layer').click();
      if (get('solo-layer').getAttribute('aria-pressed') !== 'true') throw new Error('Could not solo the audio layer.');
      get('solo-layer').click();
      get('mute-layer').click();
      if (get('mute-layer').getAttribute('aria-pressed') !== 'true') throw new Error('Could not mute the audio layer.');
      get('mute-layer').click();
      get('loop-preview').click();
      if (get('loop-preview').getAttribute('aria-pressed') !== 'true') throw new Error('Could not loop the preview.');
      get('loop-preview').click();
      if (JSON.stringify(currentEffect().cues) !== baseline) throw new Error('Variant altered a base cue.');
      const playhead = get('scrub').value;
      get('compare-variant').click();
      if (get('comparison-stage').hidden || get('scrub').value !== playhead || get('variant-picker').value !== 'review') {
        throw new Error('Base comparison lost the selected time or variant.');
      }
      if (!get('variant-diff').textContent.includes('57')) throw new Error('Variant comparison did not list the changed value.');
      get('compare-variant').click();
      if (!get('comparison-stage').hidden) throw new Error('Base comparison stayed open.');
      get('save-spec').click();
      await waitFor(() => get('project-dialog').open, 'opening Save As');
      get('project-path').value = 'effects/desktop-smoke.gspec';
      get('project-dialog').querySelector('form').requestSubmit();
      await waitFor(() => get('project-files').value === 'effects/desktop-smoke.gspec' && !get('project-dialog').open, 'saving the project file');
      select('example-picker', 'puzzle_chain');
      await waitFor(() => documentReady('puzzle_chain.gspec'), 'switching to a different example');
      select('project-files', 'effects/desktop-smoke.gspec');
      await waitFor(() => documentReady('effects/desktop-smoke.gspec'), 'reopening the saved variant');
      select('variant-picker', 'review');
      select('preview-material', 'metal');
      await waitFor(() => !get('export-assets').disabled, 'loading the bundled sprite pages');
      if (get('variant-picker').value !== 'review') throw new Error('Saved variant is missing.');
      const importedData = await (await fetch('/sprite-samples/ember-burst.sprite.json')).json();
      const transfer = new DataTransfer();
      const png = Uint8Array.from(atob(importedData.images[0]), (byte) => byte.charCodeAt(0));
      transfer.items.add(new File([png], 'smoke.png', { type: 'image/png' }));
      transfer.items.add(new File([JSON.stringify({ kind: 'effect', frames: 8, w: 64, h: 64,
        delay_ms: 30, blend: 'add', anchor: [32, 39], events: [{ name: 'motion_peak', frame: 1 }] })], 'smoke.strip.json'));
      get('sprite-panel').open = true;
      const spriteForm = get('sprite-import');
      spriteForm.elements.name.value = 'smoke-burst';
      spriteForm.elements.files.files = transfer.files;
      spriteForm.elements.files.dispatchEvent(new Event('change'));
      await waitFor(() => !get('import-frames').hidden && get('sprite-import-info').value.includes('8프레임'), 'previewing the first and last imported frames');
      spriteForm.requestSubmit();
      const edit = get('sprite-editor');
      const editStatus = edit.querySelector('[data-edit-status]');
      await waitFor(() => editStatus.value === 'sprites/smoke-burst.sprite.json' && !get('sprite-use').disabled, 'importing an external PNG and strip definition');
      const demoPanel = get('demo-characters');
      const demoRole = demoPanel.querySelector('[data-demo-role]');
      const demoPick = demoPanel.querySelector('[data-demo-sprite]');
      const sourceBeforeAssignment = get('source').value;
      const timeBeforeAssignment = get('scrub').value;
      demoRole.value = 'target';
      demoRole.dispatchEvent(new Event('change'));
      get('sprite-use-demo').click();
      await waitFor(() => demoPick.value === 'sprites/smoke-burst.sprite.json', 'assigning imported pixels to a demo role');
      if (get('source').value !== sourceBeforeAssignment || get('scrub').value !== timeBeforeAssignment) {
        throw new Error('Changing the demo cast altered the authored effect or playhead.');
      }
      demoPanel.querySelector('[data-demo-reset]').click();
      await waitFor(() => demoPick.value === '', 'restoring the original demo cast');
      demoRole.value = 'caster';
      demoRole.dispatchEvent(new Event('change'));
      demoPanel.open = false;
      const durationField = edit.querySelector('[data-frame-duration]');
      durationField.value = '38';
      durationField.dispatchEvent(new Event('change'));
      const layerField = edit.querySelector('[data-frame-layer]');
      layerField.value = '2';
      layerField.dispatchEvent(new Event('change'));
      edit.querySelector('[data-save-sprite]').click();
      await waitFor(() => editStatus.value.includes('저장됨'), 'saving the edited sprite');
      select('timeline-position', '198');
      get('sprite-use').click();
      get('save-spec').click();
      await waitFor(() => get('project-status').value.includes('저장됨'), 'saving the imported cue');
      select('example-picker', 'puzzle_chain');
      await waitFor(() => documentReady('puzzle_chain.gspec'), 'leaving the imported cue');
      select('project-files', 'effects/desktop-smoke.gspec');
      await waitFor(() => documentReady('effects/desktop-smoke.gspec'), 'reopening the imported cue');
      select('variant-picker', 'review');
      select('preview-material', 'metal');
      await waitFor(() => !get('export-assets').disabled, 'loading the restored sprite cues');
      get('previous-frame').click();
      get('export-assets').click();
      const form = get('export-form');
      form.elements.width.value = '180';
      form.elements.height.value = '100';
      form.elements.fps.value = '20';
      form.elements.stems.checked = true;
      form.dispatchEvent(new Event('input'));
      await waitFor(() => !get('export-run').disabled && get('export-list').textContent.includes('audio/stems/report.wav'), 'preflighting files in the ZIP');
      form.requestSubmit();
      await waitForExport('projectile_lab--review--metal.zip');
      get('export-dialog').close();
      select('cue-picker', '2');
      select('timeline-zoom', '2');
      get('inspector-width').value = '330';
      get('inspector-width').dispatchEvent(new Event('input'));
      await new Promise((resolve) => setTimeout(resolve, 240));
      return { saved: get('project-status').value, exported: get('export-status').value, weatherTimings };
    })().catch((error) => ({ error: error.stack || error.message }))
  `);
  if (result.error) throw new Error(result.error);
  console.log('[desktop smoke] reloading the saved workspace');
  await new Promise((resolve) => {
    window.webContents.once('did-finish-load', resolve);
    window.webContents.reload();
  });
  const restored = await window.webContents.executeJavaScript(`(async () => {
    const get = (id) => document.getElementById(id);
    const deadline = performance.now() + 7000;
    while (get('source').disabled && performance.now() < deadline) await new Promise((resolve) => setTimeout(resolve, 35));
    return get('filename').textContent === 'effects/desktop-smoke.gspec' && get('cue-picker').value === '2'
      && get('timeline-zoom').value === '2' && get('inspector-width').value === '330';
  })()`);
  if (!restored) throw new Error('The desktop workspace did not restore its file, layer, zoom, and panel width.');
  console.log(JSON.stringify(result));
  console.log('[desktop smoke] reviewing motion, engine events, and audio');
  await verifyMotion(window);
}

async function verifyMotion(window) {
  const result = await window.webContents.executeJavaScript(String.raw`
    (async () => {
      const get = (id) => document.getElementById(id);
      const documentReady = (name) => get('filename').textContent === name && !get('project-files').disabled;
      const select = (id, value) => {
        if (id === 'example-picker') {
          const more = get('example-more');
          while (!more.hidden && ![...get(id).options].some((option) => option.value === value)) more.click();
        }
        get(id).value = value;
        get(id).dispatchEvent(new Event('change'));
      };
      const waitFor = async (predicate, name, timeout = 7000) => {
        const deadline = performance.now() + timeout;
        while (!predicate()) {
          if (performance.now() > deadline) throw new Error('Motion review timed out: ' + name);
          await new Promise((resolve) => setTimeout(resolve, 35));
        }
      };
      const { referenceVideo } = await import('/web/reference-video.mjs');
      const referencePanel = document.querySelector('[data-reference-video]').closest('details').cloneNode(true);
      const ref = (key) => referencePanel.querySelector('[data-reference-' + key + ']');
      const video = ref('video');
      Object.defineProperties(video, { currentTime: { value: 0, writable: true }, readyState: { value: 2 }, duration: { value: .4 } });
      let notesCSV;
      referenceVideo(referencePanel, (value) => { notesCSV = value; });
      const loadReferenceFile = (control, file) => {
        const transfer = new DataTransfer();
        transfer.items.add(file);
        control.files = transfer.files;
        control.dispatchEvent(new Event('change'));
      };
      loadReferenceFile(ref('file'), new File([''], 'timing-fixture.webm', { type: 'video/webm' }));
      video.dispatchEvent(new Event('loadedmetadata'));
      loadReferenceFile(ref('frame-file'), new File([JSON.stringify({ source: 'timing-fixture.webm', frameTimesMs: [0, 20.5, 166.7, 181] })],
        'timing-fixture.frames.json', { type: 'application/json' }));
      await waitFor(() => ref('fps').disabled, 'loading irregular reference frame times');
      ref('next').click();
      if (ref('position').valueAsNumber !== 20.5) throw new Error('Reference should step to the first irregular frame.');
      ref('next').click();
      if (ref('position').valueAsNumber !== 166.7) throw new Error('Reference should skip the variable interval in one step.');
      ref('previous').click();
      if (ref('position').valueAsNumber !== 20.5) throw new Error('Reference should step to the same frame in reverse.');
      ref('note').value = 'Irregular frame';
      ref('mark').click();
      ref('export').click();
      if (!notesCSV.includes('evidence,note,frame') || !notesCSV.includes('"20.5"') || !notesCSV.includes('"Irregular frame","2"')) {
        throw new Error('The reference note must retain its indexed frame and fractional time.');
      }
      ref('file').value = '';
      ref('file').dispatchEvent(new Event('change'));
      const { parseSpec } = await import('/runtime/spec.mjs');
      const { planTimeline } = await import('/runtime/timeline.mjs');
      const { drawCueEffects } = await import('/runtime/visuals.mjs');
      const maskSpec = parseSpec('effect cover {\ntimeline length=200ms\ncue at=0ms visual=veil layer=0\ncue at=80ms visual=veil layer=1\n}');
      const maskPlan = planTimeline(maskSpec, { width: 40, height: 20, occluders: [
        { x: 8, y: 0, width: 14, height: 20 }, { x: 17, y: 0, width: 9, height: 20 },
      ] });
      const maskCanvas = new OffscreenCanvas(40, 20);
      const alphaAt = (x) => maskCanvas.getContext('2d').getImageData(x, 10, 1, 1).data[3];
      drawCueEffects(maskCanvas, maskPlan, 20, { transparent: true });
      if (!alphaAt(4) || alphaAt(19) || !alphaAt(30)) throw new Error('Overlapping rectangles should mask the lower layer.');
      drawCueEffects(maskCanvas, maskPlan, 100, { transparent: true });
      if (!alphaAt(19)) throw new Error('The layer in front of the mask should stay visible.');
      const { normalizeSprite } = await import('/runtime/sprites.mjs');
      const page = new OffscreenCanvas(2, 1);
      page.getContext('2d').fillRect(0, 0, 2, 1);
      const spritePath = 'sprites/layer_check.sprite.json';
      const clip = normalizeSprite({ version: 1, name: 'layer_check', pages: [{ width: 2, height: 1 }], frames: [-1, 2].map((layer, x) =>
        ({ page: 0, x, y: 0, width: 1, height: 1, duration: 50, layer })) });
      const sprites = new Map([[spritePath, { clip, images: [page], extent: 1 }]]);
      for (const layerTrack of ['cue at=0ms visual=sprite size=10px sprite=' + spritePath,
        'motion name=actor sprite=' + spritePath + ' size=10px\npose motion=actor at=0ms']) {
        const effect = parseSpec('effect layers {\ntimeline length=200ms\n' + layerTrack + '\n}');
        const layered = planTimeline(effect, { width: 40, height: 20, origin: { x: 19, y: 10 }, occluders: maskPlan.occluders });
        drawCueEffects(maskCanvas, layered, 49, { transparent: true, sprites });
        if (alphaAt(19)) throw new Error('The first sprite cel belongs behind the mask.');
        drawCueEffects(maskCanvas, layered, 50, { transparent: true, sprites });
        if (!alphaAt(19)) throw new Error('The next cel should move in front on its exact frame boundary.');
      }
      const mistSpec = parseSpec('effect mist {\ntimeline length=500ms\ncue at=0ms visual=glow size=12px target=world-field\n}');
      const mist = planTimeline(mistSpec, { width: 40, height: 20, worldBounds: { x: 60, y: 0, width: 20, height: 20 } });
      const drawMist = (x) => drawCueEffects(maskCanvas, mist, 100, { transparent: true, projectView: true, view: { x, y: 0, scale: 1 } });
      drawMist(0);
      if (alphaAt(19)) throw new Error('The mist starts outside the first viewport.');
      drawMist(50);
      const mistAlpha = alphaAt(19);
      drawMist(160);
      if (!mistAlpha || alphaAt(19)) throw new Error('The camera should pass through the stable mist field.');
      drawMist(50);
      if (alphaAt(19) !== mistAlpha) throw new Error('Returning to the mist at the same time should reproduce its pixels.');
      select('example-picker', 'inspection_cycle');
      await waitFor(() => documentReady('inspection_cycle.gspec') && !get('export-assets').disabled, 'open the inspection motion graph');
      get('game-event-input').value = JSON.stringify({ motionSignals: [{ at: 300, event: 'approach', speed: 60 }] });
      get('game-event-form').requestSubmit();
      const nextWindow = get('layer-tracks').querySelector('[data-kind="transition"][title$="920–1040 ms"]');
      nextWindow.click();
      if (Math.abs(Number(get('scrub').value) - .92) > .001) throw new Error('The second interruption window should be seekable.');
      select('timeline-position', '520');
      const motionSource = get('source').value;
      get('compare-motion').click();
      if (get('comparison-label').textContent !== '제자리' || get('primary-variant-label').textContent !== '이동'
        || get('terrain').toDataURL() === get('comparison-canvas').toDataURL() || get('source').value !== motionSource
        || Math.abs(Number(get('scrub').value) - .52) > .001) {
        throw new Error('In-place comparison should preserve the authored document and playhead while moving the alternate root.');
      }
      select('example-picker', 'relay_intercept');
      await waitFor(() => documentReady('relay_intercept.gspec') && !get('export-assets').disabled, 'open the combined relay demo');
      get('layer-tracks').querySelector('[data-kind="hold"][title^="pulse "]').click();
      if (Number(get('scrub').value) !== 1.71) throw new Error('The pulse hit stop should be seekable.');
      select('timeline-position', '855');
      const materialFrames = new Set();
      for (const material of ['metal', 'glass', 'water']) {
        select('preview-material', material);
        materialFrames.add(get('terrain').toDataURL());
      }
      if (materialFrames.size !== 3) throw new Error('The shared landing should render three distinct surface responses.');
      select('variant-picker', 'slow');
      get('compare-variant').click();
      select('compare-alignment', '@redirect');
      select('timeline-position', '1870');
      if (get('comparison-label').textContent !== '기본' || get('terrain').toDataURL() === get('comparison-canvas').toDataURL()
        || !get('variant-diff').textContent.includes('visual · 1370–2220ms · 55%')) {
        throw new Error('The scoped slowdown should differ from normal speed while displaying the shared redirect marker.');
      }
      select('example-picker', 'pressure_front');
      await waitFor(() => documentReady('pressure_front.gspec') && !get('export-assets').disabled, 'open the camera sample');
      get('compare-variant').click();
      const broadView = get('terrain').toDataURL();
      select('compare-focus', 'camera');
      if (get('terrain').toDataURL() === broadView || !get('effect-metrics').value.includes('시각 0/0')) {
        throw new Error('The camera comparison should isolate the camera view.');
      }
      get('compare-variant').click();
      const cameraKey = get('layer-tracks').querySelector('.camera-marker[title$="990 ms"]');
      cameraKey.click();
      if (get('camera-key-name').value !== '키 3 · @arrival') throw new Error('The camera track did not select the authored key.');
      const cameraForm = get('edit-camera-time');
      cameraForm.elements.time.value = '1010';
      cameraForm.requestSubmit();
      const currentEffect = () => parseSpec(get('source').value);
      if (!currentEffect().cameraKeys.some(({ sync, offset }) => sync === '@arrival' && offset === 20) || Number(get('scrub').value) !== 1.01) {
        throw new Error('Moving a camera key should preserve its marker binding.');
      }
      get('undo-source').click();
      if (!get('layer-tracks').querySelector('.camera-marker[title$="990 ms"]')) throw new Error('Camera time edit could not be undone.');
      get('timeline-marker-snap').checked = true;
      get('timeline-position').value = '1004';
      get('timeline-position').dispatchEvent(new Event('change'));
      if (Number(get('scrub').value) !== .99) throw new Error('The playhead did not snap to the arrival marker.');
      get('timeline-marker-snap').checked = false;
      get('frame-review').open = true;
      get('compare-export-frame').click();
      await waitFor(() => get('preview-export-check').value.includes('픽셀 '), 'comparing the preview to a real PNG and WAV');
      get('frame-review').open = false;
      select('example-picker', 'signal_relay');
      await waitFor(() => documentReady('signal_relay.gspec') && !get('export-assets').disabled, 'open the original sample');
      const authored = get('source').value;
      get('compare-variant').click();
      select('compare-focus', 'flash');
      const flashView = get('terrain').toDataURL();
      select('compare-focus', 'afterimage');
      if (get('terrain').toDataURL() === flashView || !get('compare-audio-field').hidden) throw new Error('Flash and afterimage isolation should select different layers.');
      select('compare-focus', 'audio');
      select('compare-audio', 'left');
      const baseWaveform = get('waveform').toDataURL();
      select('compare-audio', 'right');
      if (get('waveform').toDataURL() === baseWaveform || get('source').value !== authored) throw new Error('Changing the comparison audio should audition the other version without editing the spec.');
      get('compare-variant').click();
      const marker = get('marker-track').querySelector('[title^="contact"]');
      marker.click();
      const time = get('motion-marker-time');
      if (time.value !== '920') throw new Error('The named marker did not open its editable time.');
      time.value = '1000';
      get('edit-motion-marker').requestSubmit();
      const contactAt = () => currentEffect().markers.find(({ name }) => name === 'contact').at;
      if (contactAt() !== 1000 || get('scrub').value !== '1') {
        throw new Error('The marker edit did not update the source and seek the preview.');
      }
      get('undo-source').click();
      if (contactAt() !== 920) throw new Error('Marker edit could not be undone.');
      get('redo-source').click();
      if (contactAt() !== 1000) throw new Error('Marker edit could not be restored.');
      const poses = get('layer-tracks').querySelectorAll('.pose-marker');
      if (![...poses].some((pose) => pose.title.endsWith('1000 ms'))) throw new Error('The contact pose did not move.');
      const beforeReverse = Number(get('scrub').value);
      get('reverse-preview').click();
      get('play').click();
      await waitFor(() => Number(get('scrub').value) < beforeReverse - 0.01, 'rewind the visual and audio preview');
      if (get('play').classList.contains('playing')) get('play').click();
      get('reverse-preview').click();
      const timeEditor = get('edit-cue-time');
      get('timeline-edit').open = true;
      const lanes = get('layer-tracks');
      lanes.querySelector('button[data-cue="0"]').click();
      [...lanes.querySelectorAll('.track-label button')].find((button) => button.textContent === 'core')
        .dispatchEvent(new MouseEvent('click', { shiftKey: true, bubbles: true }));
      if (get('cue-count').value !== '2개 선택') throw new Error('Shift selection did not select both cues.');
      timeEditor.elements.delta.value = '10000';
      timeEditor.requestSubmit();
      const chargeAt = () => currentEffect().cues.find(({ name }) => name === 'charge').at;
      if (chargeAt() !== 340) throw new Error('A rejected batch move partially applied.');
      const selectedCode = get('source').value;
      const bulkEdit = get('edit-cue-values');
      bulkEdit.elements.field.value = 'opacity';
      bulkEdit.elements.value.value = '63';
      bulkEdit.requestSubmit();
      if (get('cue-values-status').value !== '2개 레이어에 적용' || (get('source').value.match(/opacity\s*=\s*63%/g) ?? []).length !== 2) {
        throw new Error('A property was not applied to both selected layers.');
      }
      get('undo-source').click();
      if (get('source').value !== selectedCode) throw new Error('Batch edit was not undone atomically.');
      lanes.querySelector('button[data-cue="0"]').click();
      timeEditor.elements.delta.value = '10';
      timeEditor.requestSubmit();
      if (chargeAt() !== 350) throw new Error('The selected cue did not move.');
      get('timeline-position').value = '500';
      get('timeline-position').dispatchEvent(new Event('change'));
      get('split-layer').click();
      if (!currentEffect().segments.some(({ cue, at }) => cue === 'charge' && at === 150)) throw new Error('The selected cue did not split.');
      get('audio-buses').open = true;
      get('edit-bus').elements.gain.value = '64';
      get('edit-bus').requestSubmit();
      if (!currentEffect().buses.some(({ audioGroup, gain }) => audioGroup === 'fx' && gain === 64)) throw new Error('The authored group gain did not update.');
      if (get('bus-meters').querySelectorAll('meter').length !== get('edit-bus').elements.group.options.length)
        throw new Error('Group peak meters are missing.');
      get('export-assets').click();
      const form = get('export-form');
      form.elements.width.value = '120';
      form.elements.height.value = '70';
      form.elements.fps.value = '10';
      form.elements.stems.checked = true;
      form.elements.groupStems.checked = true;
      form.dispatchEvent(new Event('input'));
      await waitFor(() => !get('export-run').disabled && get('export-list').textContent.includes('audio/stems/contact_tone.wav')
        && get('export-list').textContent.includes('audio/groups/fx.wav'), 'inspect the contact and group stems');
      form.requestSubmit();
      await waitFor(() => get('export-status').value.includes('완료'), 'export motion');
      const motionExport = get('export-status').value;
      get('reset').click();
      select('example-picker', 'guided_fireball');
      await waitFor(() => documentReady('guided_fireball.gspec') && !get('export-assets').disabled,
        'opening the parameterized fireball');
      select('motion-marker-name', 'land');
      const flightTime = get('motion-marker-time');
      const before = flightTime.valueAsNumber;
      if (!flightTime.disabled || before <= 700) throw new Error('The calculated landing marker is missing.');
      select('preset-picker', 'swift');
      if (flightTime.valueAsNumber >= before) throw new Error('The flight preset did not move the landing marker.');
      const velocity = [...get('preview-inputs').querySelectorAll('label')]
        .find((label) => label.textContent.includes('Travel speed')).querySelector('input');
      const fast = flightTime.valueAsNumber;
      velocity.value = '340';
      velocity.dispatchEvent(new Event('input'));
      if (flightTime.valueAsNumber <= fast) throw new Error('The travel-speed slider did not update timing live.');
      const exactVelocity = velocity.closest('.parameter-row').querySelector('input[type="number"]');
      exactVelocity.value = '400.5';
      exactVelocity.dispatchEvent(new Event('change'));
      if (velocity.value !== '400.5' || !get('flight-preview-stats').value.includes('착탄')) throw new Error('Exact speed was not applied to the preview.');
      const backdrop = document.createElement('canvas');
      backdrop.width = 32;
      backdrop.height = 20;
      backdrop.getContext('2d').fillRect(0, 0, 32, 20);
      const backgroundFiles = new DataTransfer();
      backgroundFiles.items.add(new File([await new Promise((resolve) => backdrop.toBlob(resolve))], 'backdrop.png', { type: 'image/png' }));
      get('local-background').files = backgroundFiles.files;
      get('local-background').dispatchEvent(new Event('change'));
      await waitFor(() => get('preview-background').value === 'local', 'loading a local reference background');
      get('frame-review').open = true;
      get('refresh-frame-review').click();
      if (get('frame-review-list').querySelectorAll('canvas').length < 3) throw new Error('Frame comparison did not render neighboring frames.');
      get('frame-review').open = false;
      select('preview-background', 'scene');
      get('game-event-input').value = JSON.stringify({
        flightContacts: [{ at: 410, kind: 'impact', point: { x: 150, y: 112 } }],
      });
      get('game-event-form').requestSubmit();
      if (flightTime.valueAsNumber !== 410) throw new Error('The engine impact did not move the landing marker.');
      get('component-editor').open = true;
      select('component-picker', 'examples/part_impact_burst.gspec');
      select('component-marker', 'land');
      get('attach-component').requestSubmit();
      await waitFor(() => get('component-status').value.includes('연결됨') &&
        /use "part_1" \{\s+path\s*=\s*examples\/part_impact_burst\.gspec/.test(get('source').value), 'attaching a reusable impact component');
      if (![...get('layer-list').querySelectorAll('button')].some((button) => button.textContent.includes('part_1_flash'))) {
        throw new Error('The referenced component is missing from the effect timeline.');
      }
      get('compare-variant').click();
      select('compare-preset', 'high_arc');
      if (get('comparison-stage').hidden || get('comparison-label').textContent !== 'high_arc') {
        throw new Error('A named flight preset cannot be compared on the same preview.');
      }
      const flightImpactMs = flightTime.valueAsNumber;
      get('reset').click();
      select('example-picker', 'reward_reveal');
      await waitFor(() => documentReady('reward_reveal.gspec') && !get('export-assets').disabled &&
        [...get('layer-tracks').querySelectorAll('.lane-region')].some(({ title }) => title.includes('glyph_cast')),
        'loading the sprite alpha mask and grouped bursts');
      select('example-picker', 'element_sound_lab');
      await waitFor(() => documentReady('element_sound_lab.gspec') && !get('save-audio-recipe').disabled &&
        ['lightning_leader', 'lightning_strike', 'lightning_roll'].every((cue) =>
          [...get('layer-list').querySelectorAll('button')].some((button) => button.textContent.includes(cue))),
        'loading sound-only components');
      select('project-files', 'sample_trim.gspec');
      await waitFor(() => documentReady('sample_trim.gspec') && !get('sample-trim').hidden,
        'opening a project stereo waveform');
      get('sample-position').value = 51;
      get('sample-position').dispatchEvent(new Event('input'));
      get('sample-snap-zero').checked = false;
      get('sample-set-start').click();
      if (!get('source').value.includes('sampleStart=51ms')) throw new Error('Waveform trim did not update the spec.');
      get('format-source').click();
      const sample = currentEffect().cues.find(({ audio }) => audio === 'sample');
      if (!get('source').value.includes('audio "sample" {') || sample?.sampleStart !== 51) {
        throw new Error('Block formatting did not preserve the authored sample trim.');
      }
      get('save-audio-recipe').click();
      await waitFor(() => get('project-status').textContent.includes('sample_trim.sound.json'), 'saving the sound recipe');
      get('reset').click();
      select('example-picker', 'crowd_pulse');
      await waitFor(() => documentReady('crowd_pulse.gspec') && !get('export-assets').disabled, 'opening a dense effect');
      get('audio-diagnostics').open = true;
      get('measure-preview').click();
      await waitFor(() => get('performance-results').value.includes('MiB'), 'measuring preview budgets', 20000);
      const previewPerformance = get('performance-results').value.split('\n');
      if (previewPerformance.length !== 4 || !previewPerformance.every((line, i) => i === 3 || line.includes('p95'))) {
        throw new Error('The preview report did not measure the three profiles.');
      }
      return { motion: motionExport, flightImpactMs, previewPerformance };
    })().catch((error) => ({ error: error.stack || error.message }))
  `, true);
  if (result.error) throw new Error(result.error);
  console.log(JSON.stringify(result));
}

module.exports = { verifyEditor };
