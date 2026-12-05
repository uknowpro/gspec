async function verifyEditor(window) {
  const result = await window.webContents.executeJavaScript(`
    (async () => {
      const get = (id) => document.getElementById(id);
      const waitFor = async (test) => {
        const deadline = performance.now() + 7000;
        while (!test()) {
          if (performance.now() > deadline) throw new Error('Editor smoke test timed out.');
          await new Promise((resolve) => setTimeout(resolve, 35));
        }
      };
      await waitFor(() => !get('play').disabled && !get('project-controls').hidden);
      get('example-picker').value = 'puzzle_chain';
      get('example-picker').dispatchEvent(new Event('change'));
      await waitFor(() => get('filename').textContent === 'puzzle_chain.gspec' && !get('play').disabled);
      get('save-spec').click();
      await waitFor(() => get('project-dialog').open);
      get('project-path').value = 'effects/desktop-smoke.gspec';
      get('project-dialog').querySelector('form').requestSubmit();
      await waitFor(() => get('project-status').value.includes('desktop-smoke.gspec') && !get('project-dialog').open);
      get('previous-frame').click();
      get('export-assets').click();
      const form = get('export-form');
      form.elements.width.value = '180';
      form.elements.height.value = '100';
      form.elements.fps.value = '10';
      form.requestSubmit();
      await waitFor(() => get('export-status').value.includes('puzzle_chain.zip'));
      return { saved: get('project-status').value, exported: get('export-status').value };
    })()
  `);
  console.log(JSON.stringify(result));
}

module.exports = { verifyEditor };
