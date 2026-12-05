async function verifyEditor(window) {
  const result = await window.webContents.executeJavaScript(String.raw`
    (async () => {
      const get = (id) => document.getElementById(id);
      const waitFor = async (test, description) => {
        const deadline = performance.now() + 7000;
        while (!test()) {
          if (performance.now() > deadline) throw new Error('Editor timed out while ' + description);
          await new Promise((resolve) => setTimeout(resolve, 35));
        }
      };
      const select = (id, value) => {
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
      if (get('project-files').querySelector('option[value="crlf.gspec"]')) {
        select('project-files', 'crlf.gspec');
        await waitFor(() => get('filename').textContent === 'puzzle_chain.gspec', 'opening a CRLF project file');
        if (document.body.dataset.unsaved !== 'false') throw new Error('Opening CRLF source marked it unsaved.');
      }
      select('example-picker', 'projectile_lab');
      await waitFor(() => get('filename').textContent === 'projectile_lab.gspec' && !get('play').disabled, 'loading the projectile sample');
      select('cue-picker', '0');
      const baseline = get('source').value;
      const variantForm = get('create-variant');
      variantForm.elements.name.value = 'review';
      variantForm.requestSubmit();
      if (get('variant-picker').value !== 'review') throw new Error('Could not create a named variant.');
      select('cue-group', 'visual');
      changeField('color', '#00e1ff');
      select('cue-picker', '2');
      select('cue-group', 'audio');
      changeField('gain', '57');
      for (const line of baseline.split('\n').filter((line) => /cue name=(muzzle|report) /.test(line))) {
        if (!get('source').value.includes(line)) throw new Error('Variant altered a base cue.');
      }
      get('compare-variant').click();
      if (get('variant-picker').value !== 'base') throw new Error('Base comparison failed.');
      get('compare-variant').click();
      if (get('variant-picker').value !== 'review') throw new Error('Variant comparison failed.');
      get('save-spec').click();
      await waitFor(() => get('project-dialog').open, 'opening Save As');
      get('project-path').value = 'effects/desktop-smoke.gspec';
      get('project-dialog').querySelector('form').requestSubmit();
      await waitFor(() => get('project-files').value === 'effects/desktop-smoke.gspec' && !get('project-dialog').open, 'saving the project file');
      select('example-picker', 'puzzle_chain');
      await waitFor(() => get('filename').textContent === 'puzzle_chain.gspec', 'switching to a different example');
      select('project-files', 'effects/desktop-smoke.gspec');
      await waitFor(() => get('filename').textContent === 'projectile_lab.gspec' && !get('project-files').disabled, 'reopening the saved variant');
      select('variant-picker', 'review');
      select('preview-material', 'metal');
      await waitFor(() => !get('export-assets').disabled, 'loading the bundled sprite pages');
      if (get('variant-picker').value !== 'review') throw new Error('Saved variant is missing.');
      get('previous-frame').click();
      get('export-assets').click();
      const form = get('export-form');
      form.elements.width.value = '180';
      form.elements.height.value = '100';
      form.elements.fps.value = '20';
      form.elements.stems.checked = true;
      form.requestSubmit();
      await waitFor(() => get('export-status').value.includes('projectile_lab--review--metal.zip'), 'exporting the selected variant');
      return { saved: get('project-status').value, exported: get('export-status').value };
    })().catch((error) => ({ error: error.stack || error.message }))
  `);
  if (result.error) throw new Error(result.error);
  console.log(JSON.stringify(result));
}

module.exports = { verifyEditor };
