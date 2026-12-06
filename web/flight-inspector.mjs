import { motionPoint } from '../runtime/motion.mjs';
import { drawCueEffects, projectWorldView } from '../runtime/visuals.mjs';

const fieldNames = {
  arc: ['arcHeight'],
  curve: ['curveOffset'],
  homing: ['turnRate'],
  spiral: ['spiralRadius', 'spiralTurns'],
};
const units = { arcHeight: 'px', curveOffset: 'px', turnRate: 'deg/s', spiralRadius: 'px', spiralTurns: '' };
const defaults = { arcHeight: 54, curveOffset: 48, turnRate: 360, spiralRadius: 28, spiralTurns: 2 };
const labels = { impact: '착탄', bounce: '도탄', pierce: '관통' };
const pivot = { x: 0, y: 0 };

function lens(canvas, state, time, focus, scale, sprites) {
  const { plan, motion, scene } = state;
  const view = { x: focus.x - plan.width / 2, y: focus.y - plan.height / 2, scale };
  const context = canvas.getContext('2d');
  context.setTransform(canvas.width / plan.width, 0, 0, canvas.height / plan.height, 0, 0);
  context.fillStyle = '#131B2C';
  context.fillRect(0, 0, plan.width, plan.height);
  context.save();
  projectWorldView(context, plan, view);
  for (const obstacle of scene.flightObstacles ?? []) {
    context.fillStyle = obstacle.kind === 'pierce' ? '#324558' : obstacle.kind === 'bounce' ? '#526478' : '#50475A';
    context.fillRect(obstacle.x, obstacle.y, obstacle.width, obstacle.height);
  }
  const poses = motion.poses;
  context.beginPath();
  for (const [index, { x, y }] of poses.entries()) {
    if (!index) context.moveTo(x, y);
    else context.lineTo(x, y);
  }
  context.strokeStyle = '#6F92AD';
  context.lineWidth = 1 / scale;
  context.setLineDash([3 / scale, 3 / scale]);
  context.stroke();
  context.setLineDash([]);
  for (const { point, normal, kind } of plan.flight.contacts) {
    context.fillStyle = kind === 'pierce' ? '#77D9BC' : '#FFCC85';
    context.fillRect(point.x - 2 / scale, point.y - 2 / scale, 4 / scale, 4 / scale);
    if (!normal) continue;
    context.beginPath();
    context.moveTo(point.x, point.y);
    context.lineTo(point.x + normal.x * 10 / scale, point.y + normal.y * 10 / scale);
    context.strokeStyle = context.fillStyle;
    context.stroke();
  }
  context.restore();
  drawCueEffects(canvas, plan, time, { sprites, shake: false, view, projectView: true });
}

export function flightInspector(panel, edit, seek) {
  const form = panel.querySelector('form');
  const path = form.elements.flightPath;
  const feedback = panel.querySelector('output');
  const contacts = panel.querySelector('[data-flight-contacts]');
  const compare = panel.querySelector('[data-flight-compare]');
  const lenses = panel.querySelector('[data-flight-lenses]');
  const views = [...lenses.querySelectorAll('canvas')];
  let state, lastTime = 0, sprites;

  function render() {
    if (!state || !panel.open || !compare.checked) return;
    const at = Math.max(state.plan.flight.launch, Math.min(state.plan.flight.end, lastTime));
    const focus = motionPoint(state.motion, at, pivot);
    if (!focus) return;
    lens(views[0], state, lastTime, focus, 1.75, sprites);
    lens(views[1], state, lastTime, focus, 0.72, sprites);
  }

  function updatePathFields() {
    for (const label of form.querySelectorAll('[data-flight-setting]')) {
      label.hidden = !fieldNames[path.value]?.includes(label.dataset.flightSetting);
    }
  }
  path.addEventListener('change', updatePathFields);
  panel.addEventListener('toggle', render);
  compare.addEventListener('change', () => { lenses.hidden = !compare.checked; render(); });
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    if (!state) return;
    try {
      const fields = { flightPath: path.value };
      for (const name of fieldNames[path.value] ?? []) {
        const value = form.elements[name].value.trim();
        if (!value) continue;
        if (!/^\$[a-z][\w-]*$|^-?\d+(?:\.\d+)?$/i.test(value)) throw new RangeError('숫자 또는 $입력 이름을 사용하세요.');
        fields[name] = value.startsWith('$') ? value : value + units[name];
      }
      edit(state.config.line, fields);
      feedback.value = '투사체 코드에 적용했습니다.';
    } catch (error) { feedback.value = error.message; }
  });
  return {
    update(plan, config, scene) {
      const motion = plan?.motionByName?.get(config?.motion);
      panel.hidden = !motion || !plan.flight;
      if (panel.hidden) { state = undefined; return; }
      state = { plan, config, motion, scene };
      path.querySelector('[data-flight-reference]')?.remove();
      if (config.flightPath.startsWith('$')) {
        const option = new Option('입력 ' + config.flightPath, config.flightPath);
        option.dataset.flightReference = '';
        path.prepend(option);
      }
      path.value = config.flightPath;
      for (const name of Object.keys(units)) form.elements[name].value = config[name] ?? defaults[name];
      updatePathFields();
      contacts.replaceChildren(...plan.flight.contacts.map(({ at, point, kind, branch, source, material }) => {
        const row = document.createElement('li');
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'button subtle compact';
        const details = [Math.round(at) + 'ms', labels[kind] ?? kind, source === 'host' ? '게임 이벤트' : '미리보기 충돌',
          material, branch, '(' + point.x.toFixed(1) + ', ' + point.y.toFixed(1) + ')'].filter(Boolean);
        const cues = plan.events.filter(({ time, flightHit }) => time === at && flightHit?.kind === kind && flightHit.branch === branch)
          .map(({ name, visual }) => name ?? visual);
        button.textContent = details.join(' · ');
        button.addEventListener('click', () => seek(at / 1000));
        row.append(button);
        if (cues.length) row.append(' → ' + cues.join(', '));
        return row;
      }));
      contacts.hidden = !contacts.children.length;
    },
    paint(time, assets) {
      lastTime = time;
      sprites = assets;
      render();
    },
  };
}
