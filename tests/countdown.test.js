// The 3-2-1 into each workout step: each number once, at the right second,
// and none for a step too short to count down.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { createCountdown } from '../frontend/js/ui/countdown.js';

function fakeOverlay() {
  const shown = [];
  const el = {
    textContent: '',
    offsetWidth: 0,
    classList: {
      add: (c) => { if (c === 'is-showing') shown.push(el.textContent); },
      remove: () => {},
    },
  };
  return { el, shown };
}

const state = (segmentIndex, duration, remaining) => ({
  segmentIndex,
  currentSegment: { duration_sec: duration },
  remainingInSegmentSec: remaining,
  isComplete: false,
});

describe('countdown', () => {
  test('shows 3, 2, 1 once each over the last three seconds of a step', () => {
    const { el, shown } = fakeOverlay();
    const countdown = createCountdown({ overlayEl: el });
    for (let left = 30; left > 0; left -= 0.1) countdown.update(state(0, 30, left));
    assert.deepEqual(shown, ['3', '2', '1']);
  });

  test('starts again for the next step', () => {
    const { el, shown } = fakeOverlay();
    const countdown = createCountdown({ overlayEl: el });
    for (let left = 10; left > 0; left -= 0.25) countdown.update(state(0, 10, left));
    for (let left = 10; left > 0; left -= 0.25) countdown.update(state(1, 10, left));
    assert.deepEqual(shown, ['3', '2', '1', '3', '2', '1']);
  });

  test('a step shorter than five seconds gets none', () => {
    const { el, shown } = fakeOverlay();
    const countdown = createCountdown({ overlayEl: el });
    for (let left = 4; left > 0; left -= 0.1) countdown.update(state(0, 4, left));
    assert.deepEqual(shown, []);
  });

  test('beeps on each number and a long tone as the step changes, unless turned off', () => {
    const tones = [];
    globalThis.window = {
      AudioContext: class {
        constructor() { this.state = 'running'; this.currentTime = 0; this.destination = {}; }
        // Each oscillator records the pitch it's given.
        createOscillator() {
          return {
            frequency: { set value(hz) { tones.push(hz); } },
            connect: (gain) => gain,
            start() {},
            stop() {},
          };
        }
        createGain() {
          return { gain: { setValueAtTime() {}, linearRampToValueAtTime() {} }, connect: (out) => out };
        }
      },
    };
    try {
      let soundOn = true;
      const { el } = fakeOverlay();
      const countdown = createCountdown({ overlayEl: el, soundOn: () => soundOn });
      countdown.unlock();
      for (let left = 10; left > 0; left -= 0.25) countdown.update(state(0, 10, left));
      countdown.update(state(1, 10, 10));
      assert.deepEqual(tones, [880, 880, 880, 1320]);
      soundOn = false;
      for (let left = 10; left > 0; left -= 0.25) countdown.update(state(1, 10, left));
      assert.equal(tones.length, 4, 'silent, numbers only');
    } finally {
      delete globalThis.window;
    }
  });
});
