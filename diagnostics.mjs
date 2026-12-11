export const DEFAULT_THRESHOLD = 0.10;
export const MIN_THRESHOLD = 0.02;
export const MAX_THRESHOLD = 0.50;

const SETTLE_MS = 500;
const SAMPLE_MS = 2000;
const MIN_SAMPLES = 10;
const MAX_SAMPLE_GAP_MS = 250;
const MOVEMENT_THRESHOLD = 0.65;
const DIRECTIONS = [
  { name: 'left', axis: 0, sign: -1 },
  { name: 'right', axis: 0, sign: 1 },
  { name: 'up', axis: 1, sign: -1 },
  { name: 'down', axis: 1, sign: 1 },
];

export function validAxes(axes) {
  return axes && axes.length >= 4 &&
    Array.from(axes).slice(0, 4).every(value =>
      Number.isFinite(value) && value >= -1 && value <= 1);
}

export class DriftTest {
  constructor(threshold) {
    if (!Number.isFinite(threshold) || threshold < MIN_THRESHOLD || threshold > MAX_THRESHOLD) {
      throw new RangeError('Threshold must be between 0.02 and 0.50.');
    }
    this.threshold = threshold;
    this.phase = 'ready';
    this.steps = [
      { name: 'Initial rest', stick: null },
      ...[0, 1].flatMap(stick => DIRECTIONS.map(direction => ({
        ...direction,
        name: `${stick === 0 ? 'Left' : 'Right'} stick ${direction.name}`,
        stick,
      }))),
    ];
    this.stepIndex = 0;
    this.measurements = [];
    this.reason = '';
  }

  get step() {
    return this.steps[this.stepIndex];
  }

  startSampling(now) {
    if (this.phase !== 'ready' && this.phase !== 'release') {
      throw new Error('Sampling cannot start at this point in the test.');
    }
    this.phase = 'settling';
    this.startedAt = now;
    this.lastSampleAt = null;
    this.samples = [];
  }

  observe(now, axes) {
    if (this.phase === 'complete' || this.phase === 'incomplete') return;
    if (!validAxes(axes) || !Number.isFinite(now)) {
      this.interrupt('Controller axis readings are unavailable or invalid.');
      return;
    }

    if (this.phase === 'move') {
      const step = this.step;
      if (axes[step.stick * 2 + step.axis] * step.sign >= MOVEMENT_THRESHOLD) {
        this.phase = 'release';
      }
      return;
    }

    if (this.phase !== 'settling' && this.phase !== 'sampling') return;
    if (this.phase === 'settling') {
      if (now - this.startedAt < SETTLE_MS) return;
      this.phase = 'sampling';
      this.sampleStartedAt = now;
    }
    if (this.lastSampleAt !== null && now - this.lastSampleAt > MAX_SAMPLE_GAP_MS) {
      this.interrupt('Sampling was interrupted. Restart the test with the page visible.');
      return;
    }
    this.lastSampleAt = now;
    this.samples.push(Array.from(axes).slice(0, 4));
    if (now - this.sampleStartedAt < SAMPLE_MS) return;
    if (this.samples.length < MIN_SAMPLES) {
      this.interrupt('Not enough input samples were collected. Restart the test.');
      return;
    }

    const sticks = [0, 1].map(stick => {
      const x = this.samples.reduce((sum, sample) => sum + sample[stick * 2], 0) / this.samples.length;
      const y = this.samples.reduce((sum, sample) => sum + sample[stick * 2 + 1], 0) / this.samples.length;
      return { x, y, offset: Math.hypot(x, y) };
    });
    this.measurements.push({ name: this.step.name, stick: this.step.stick, sticks });
    this.stepIndex += 1;
    this.phase = this.stepIndex === this.steps.length ? 'complete' : 'move';
  }

  interrupt(reason) {
    if (this.phase === 'complete' || this.phase === 'incomplete') return;
    this.reason = reason;
    this.phase = 'incomplete';
  }

  get result() {
    if (this.phase !== 'complete') return null;
    return this.findings;
  }

  get findings() {
    if (!this.measurements.length) return [];
    return [0, 1].map(stick => {
      const relevant = this.measurements.filter(item => item.stick === null || item.stick === stick);
      const worst = relevant.reduce((a, b) => a.sticks[stick].offset >= b.sticks[stick].offset ? a : b);
      return {
        stick,
        worstStep: worst.name,
        ...worst.sticks[stick],
        suspected: worst.sticks[stick].offset - this.threshold > 1e-12,
      };
    });
  }
}
