import { DEFAULT_THRESHOLD, MAX_THRESHOLD, MIN_THRESHOLD, DriftTest, validAxes } from './diagnostics.mjs';

const $ = id => document.getElementById(id);
const buttonNames = [
  'Bottom / Cross / A', 'Right / Circle / B', 'Left / Square / X', 'Top / Triangle / Y',
  'Left bumper', 'Right bumper', 'Left trigger', 'Right trigger',
  'Select / Share', 'Start / Options', 'Left stick press', 'Right stick press',
  'D-pad up', 'D-pad down', 'D-pad left', 'D-pad right', 'Home',
];
let selectedIndex = null;
let selectedId = null;
let listSignature = '';
let currentGamepad = null;
let test = null;
let inputSignature = null;
let apiError = '';
let lastSupport = false;

function interrupt(reason) {
  if (test && test.phase !== 'complete' && test.phase !== 'incomplete') {
    test.interrupt(reason);
    renderTest();
  }
}

function selectGamepad(index, pads) {
  const pad = pads.find(item => item.index === index);
  if (selectedIndex !== index || selectedId !== (pad ? pad.id : null)) {
    interrupt('The selected controller changed or disconnected.');
    if (test && test.phase === 'complete') test = null;
    selectedIndex = index;
    selectedId = pad ? pad.id : null;
    inputSignature = null;
  }
}

function updateControllers(pads) {
  const selected = pads.find(pad => pad.index === selectedIndex && pad.id === selectedId);
  if (!selected) selectGamepad(pads.length ? pads[0].index : null, pads);
  const signature = JSON.stringify(pads.map(pad => [pad.index, pad.id]));
  if (signature !== listSignature) {
    listSignature = signature;
    $('controller-select').replaceChildren();
    for (const pad of pads) {
      const option = document.createElement('option');
      option.value = String(pad.index);
      option.textContent = `${pad.id} (#${pad.index + 1})`;
      $('controller-select').append(option);
    }
  }
  $('controller-label').hidden = pads.length === 0;
  if (selectedIndex !== null) $('controller-select').value = String(selectedIndex);
  currentGamepad = pads.find(pad => pad.index === selectedIndex && pad.id === selectedId) || null;
  const pad = currentGamepad;
  $('connection-status').textContent = apiError || (pad
    ? `Connected · ${pad.mapping === 'standard' ? 'Standard mapping' : 'Nonstandard mapping'} · ${pad.axes.length} axes / ${pad.buttons.length} buttons`
    : 'Connect a controller, focus this page, and press a button.');
}

function createTiles(container, names) {
  container.replaceChildren(...names.map(name => {
    const tile = document.createElement('div');
    tile.className = 'input-tile';
    const label = document.createElement('span');
    label.textContent = name;
    const value = document.createElement('strong');
    tile.append(label, value);
    return tile;
  }));
}

function showInputs(pad) {
  const standard = pad && pad.mapping === 'standard' && validAxes(pad.axes);
  const signature = pad ? JSON.stringify([pad.index, pad.id, pad.mapping, pad.buttons.length, pad.axes.length]) : '';
  if (signature !== inputSignature) {
    inputSignature = signature;
    if (pad) {
      createTiles($('buttons'), pad.buttons.map((_, i) =>
        pad.mapping === 'standard' ? (buttonNames[i] || `Button ${i}`) : `Button ${i}`));
      createTiles($('axes'), Array.from(pad.axes, (_, i) => `Axis ${i}`));
    } else {
      $('buttons').textContent = 'Waiting for controller input.';
      $('axes').textContent = 'Waiting for controller input.';
    }
  }
  $('mapping-note').textContent = standard
    ? 'Values are normalized from -1.00 to 1.00; small offsets can be normal.'
    : 'Stick visualizations and the guided test require a standard-mapped controller with four valid axes. Raw inputs are shown below.';
  for (const [i, name] of ['left', 'right'].entries()) {
    const x = standard ? pad.axes[i * 2] : 0;
    const y = standard ? pad.axes[i * 2 + 1] : 0;
    $(`${name}-dot`).style.left = `${50 + x * 50}%`;
    $(`${name}-dot`).style.top = `${50 + y * 50}%`;
    $(`${name}-values`).textContent = standard ? `X ${x.toFixed(2)}   Y ${y.toFixed(2)}` : 'X --   Y --';
  }
  if (!pad) return;
  Array.from(pad.buttons).forEach((button, i) => {
    const tile = $('buttons').children[i];
    tile.classList.toggle('active', button.pressed || button.value > 0.05);
    tile.lastChild.textContent = `${button.value.toFixed(2)}${button.pressed ? ' · pressed' : ''}`;
  });
  Array.from(pad.axes).forEach((value, i) => {
    $('axes').children[i].lastChild.textContent = Number.isFinite(value) ? value.toFixed(3) : 'Invalid';
  });
}

function addResult(title, detail, warning) {
  const line = document.createElement('p');
  line.className = warning ? 'result warning' : 'result';
  const strong = document.createElement('strong');
  strong.textContent = title;
  line.append(strong, document.createTextNode(` ${detail}`));
  $('test-results').append(line);
}

function showPreliminaryFindings() {
  for (const result of test.findings.filter(item => item.suspected)) {
    addResult(`${result.stick === 0 ? 'Left' : 'Right'} stick: suspected drift (preliminary).`,
      `Resting offset: ${result.offset.toFixed(3)} (${result.worstStep}; X ${result.x.toFixed(3)}, Y ${result.y.toFixed(3)}). Threshold: ${test.threshold.toFixed(2)}. Complete the test if possible.`, true);
  }
}

function renderTest() {
  const pad = currentGamepad;
  const supported = !!(pad && pad.mapping === 'standard' && validAxes(pad.axes));
  const active = test && !['complete', 'incomplete'].includes(test.phase);
  const phase = test ? test.phase : 'ready';
  $('threshold').disabled = !!active;
  $('cancel-test').hidden = !active;
  $('test-action').hidden = active && !['release'].includes(phase);
  $('test-action').disabled = !supported || !!apiError;
  $('test-badge').textContent = phase === 'complete' ? 'COMPLETE' : phase === 'incomplete' ? 'INCOMPLETE' : active ? 'IN PROGRESS' : 'READY';
  $('test-results').replaceChildren();

  if (!active) {
    $('test-progress').textContent = phase === 'complete' ? 'TEST COMPLETE' : phase === 'incomplete' ? 'TEST INCOMPLETE' : 'BEFORE YOU START';
    $('test-prompt').textContent = phase === 'complete' ? 'Results are ready' : phase === 'incomplete' ? 'No verdict available' : 'Let go of both sticks';
    $('test-detail').textContent = phase === 'incomplete' ? test.reason : 'Place your controller on a stable surface. We will guide you through each direction.';
    $('test-action').textContent = test ? 'Restart drift test' : 'Start drift test';
    if (test && phase === 'complete') {
      for (const result of test.result) {
        addResult(`${result.stick === 0 ? 'Left' : 'Right'} stick: ${result.suspected ? 'suspected drift' : 'passed'}.`,
          `Largest resting offset: ${result.offset.toFixed(3)} (${result.worstStep}; X ${result.x.toFixed(3)}, Y ${result.y.toFixed(3)}). Threshold: ${test.threshold.toFixed(2)}.`, result.suspected);
      }
    } else if (test) {
      showPreliminaryFindings();
    }
    return;
  }
  $('test-progress').textContent = `STEP ${test.stepIndex + 1} OF ${test.steps.length}`;
  if (phase === 'move') {
    $('test-prompt').textContent = `Move the ${test.step.name.toLowerCase()}`;
    $('test-detail').textContent = 'Push the stick in the indicated direction until the movement is detected.';
  } else if (phase === 'release') {
    $('test-prompt').textContent = 'Release both sticks';
    $('test-detail').textContent = 'Let go completely, then select “I have released” to measure the resting position.';
    $('test-action').textContent = 'I have released';
  } else {
    $('test-prompt').textContent = phase === 'settling' ? 'Let the sticks settle' : 'Measuring resting position';
    $('test-detail').textContent = 'Keep both sticks untouched until this step finishes.';
  }
  showPreliminaryFindings();
}

$('controller-select').addEventListener('change', event => {
  const pads = Array.from(navigator.getGamepads()).filter(Boolean);
  selectGamepad(Number(event.target.value), pads);
  updateControllers(pads);
  showInputs(currentGamepad);
  renderTest();
});

$('test-action').addEventListener('click', () => {
  if (test && test.phase === 'release') {
    test.startSampling(performance.now());
  } else {
    const threshold = Number($('threshold').value);
    if (!$('threshold').value || !Number.isFinite(threshold) || threshold < MIN_THRESHOLD || threshold > MAX_THRESHOLD) {
      $('threshold').setCustomValidity(`Enter a value from ${MIN_THRESHOLD.toFixed(2)} to ${MAX_THRESHOLD.toFixed(2)}.`);
      $('threshold').reportValidity();
      return;
    }
    $('threshold').setCustomValidity('');
    test = new DriftTest(threshold);
    test.startSampling(performance.now());
  }
  renderTest();
});
$('threshold').addEventListener('input', () => $('threshold').setCustomValidity(''));
$('threshold').value = DEFAULT_THRESHOLD.toFixed(2);
$('cancel-test').addEventListener('click', () => interrupt('The test was ended before all steps were completed.'));
document.addEventListener('visibilitychange', () => {
  if (document.hidden) interrupt('The page was hidden during the test.');
});
window.addEventListener('gamepaddisconnected', event => {
  if (event.gamepad.index === selectedIndex) interrupt('The selected controller disconnected.');
});

function tick() {
  let pads = [];
  try {
    if (typeof navigator.getGamepads !== 'function') throw new Error('This browser does not support the Gamepad API.');
    pads = Array.from(navigator.getGamepads()).filter(Boolean);
    apiError = '';
  } catch (error) {
    apiError = `Cannot access gamepads: ${error.message}`;
    interrupt(apiError);
  }
  const previous = currentGamepad;
  updateControllers(pads);
  showInputs(currentGamepad);
  const supported = !!(currentGamepad && currentGamepad.mapping === 'standard' && validAxes(currentGamepad.axes) && !apiError);
  if (test && !['complete', 'incomplete'].includes(test.phase) && !supported) {
    interrupt('The selected controller no longer provides valid standard-mapped stick inputs.');
  }
  if (test && currentGamepad && !document.hidden) {
    const phase = test.phase;
    test.observe(performance.now(), currentGamepad.axes);
    if (phase !== test.phase) renderTest();
  }
  if (supported !== lastSupport || (previous !== currentGamepad && (!previous || !currentGamepad || previous.index !== currentGamepad.index || previous.id !== currentGamepad.id || previous.mapping !== currentGamepad.mapping))) {
    renderTest();
  }
  lastSupport = supported;
  requestAnimationFrame(tick);
}
renderTest();
requestAnimationFrame(tick);
