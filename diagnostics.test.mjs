import test from 'node:test';
import assert from 'node:assert/strict';
import { DriftTest, validAxes } from './diagnostics.mjs';

function sample(testCase, start, axes) {
  testCase.startSampling(start);
  for (let time = start + 500; time <= start + 2500; time += 100) {
    testCase.observe(time, axes);
  }
}

function finish(testCase, restingAxes = () => [0, 0, 0, 0]) {
  let time = 0;
  sample(testCase, time, restingAxes(0));
  for (let i = 1; i < 9; i++) {
    time += 3000;
    const step = testCase.step;
    const moved = [0, 0, 0, 0];
    moved[step.stick * 2 + step.axis] = step.sign * 0.8;
    testCase.observe(time, moved);
    assert.equal(testCase.phase, 'release');
    sample(testCase, time, restingAxes(i));
  }
}

test('a centered controller passes only after all directions are tested', () => {
  const check = new DriftTest(0.1);
  assert.equal(check.result, null);
  finish(check);
  assert.equal(check.phase, 'complete');
  assert.equal(check.measurements.length, 9);
  assert.deepEqual(check.result.map(result => result.suspected), [false, false]);
});

test('detects an off-center stick after moving left, without hiding initial drift', () => {
  const check = new DriftTest(0.1);
  finish(check, step => step === 1 ? [-0.4, 0, 0, 0] : [0, 0, 0.12, 0]);
  assert.equal(check.result[0].suspected, true);
  assert.equal(check.result[0].worstStep, 'Left stick left');
  assert.equal(check.result[1].suspected, true);
  assert.equal(check.result[1].worstStep, 'Initial rest');
});

test('a threshold is inclusive and uses radial distance', () => {
  const check = new DriftTest(0.1);
  finish(check, () => [0.06, 0.08, 0.11, 0]);
  assert.ok(Math.abs(check.result[0].offset - 0.1) < 1e-12);
  assert.equal(check.result[0].suspected, false);
  assert.equal(check.result[1].suspected, true);
  assert.throws(() => new DriftTest(0.01), RangeError);
  assert.throws(() => new DriftTest(NaN), RangeError);
});

test('movement in the wrong direction or insufficient movement cannot advance', () => {
  const check = new DriftTest(0.1);
  sample(check, 0, [0, 0, 0, 0]);
  check.observe(3000, [0.9, 0, 0, 0]);
  check.observe(3100, [-0.64, 0, 0, 0]);
  assert.equal(check.phase, 'move');
  assert.equal(check.result, null);
});

test('exposes an observed off-center stick even if a later movement is impossible', () => {
  const check = new DriftTest(0.1);
  sample(check, 0, [-0.5, 0, 0, 0]);
  assert.equal(check.phase, 'move');
  assert.equal(check.findings[0].suspected, true);
  assert.equal(check.result, null);
  check.interrupt('Could not move the stick.');
  assert.equal(check.findings[0].suspected, true);
  assert.equal(check.result, null);
});

test('interruptions, invalid axes and sampling gaps cannot produce a pass', () => {
  const stopped = new DriftTest(0.1);
  stopped.interrupt('disconnected');
  assert.equal(stopped.phase, 'incomplete');
  assert.equal(stopped.result, null);
  assert.equal(stopped.reason, 'disconnected');

  const invalid = new DriftTest(0.1);
  invalid.startSampling(0);
  invalid.observe(500, [0, 0, NaN, 0]);
  assert.equal(invalid.phase, 'incomplete');
  assert.equal(invalid.result, null);
  assert.equal(validAxes([0, 0, 0]), false);
  assert.equal(validAxes([0, 0, 0, 1.1]), false);

  const gap = new DriftTest(0.1);
  gap.startSampling(0);
  gap.observe(500, [0, 0, 0, 0]);
  gap.observe(1000, [0, 0, 0, 0]);
  assert.equal(gap.phase, 'incomplete');
  assert.equal(gap.result, null);
});
