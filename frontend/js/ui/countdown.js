// The countdown into each workout step, like a race start: 3, 2, 1 shown big
// in the middle of the screen, each fading as the next second comes, with a
// short beep on each and a long, higher one as the new step begins. Steps
// shorter than MIN_STEP_SEC get no countdown (it would start with them).
//
// The tones come from Web Audio, so there's nothing to download. Browsers
// only let a page make sound after a click: unlock() is called as a ride
// starts, which follows one.

const MIN_STEP_SEC = 5;
const BEEP = { freq: 880, ms: 150 };
const GO = { freq: 1320, ms: 550 };
const VOLUME = 0.25;

export function createCountdown({ overlayEl, soundOn = () => true }) {
  let ctx = null;
  let lastKey = null;
  let lastIndex = null;

  function tone({ freq, ms }) {
    if (!soundOn() || !ctx || ctx.state !== 'running') return;
    const start = ctx.currentTime;
    const end = start + ms / 1000;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'square';
    osc.frequency.value = freq;
    // A quick rise and fall, so the tone doesn't click.
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(VOLUME, start + 0.01);
    gain.gain.setValueAtTime(VOLUME, end - 0.03);
    gain.gain.linearRampToValueAtTime(0, end);
    osc.connect(gain).connect(ctx.destination);
    osc.start(start);
    osc.stop(end);
  }

  function flash(text) {
    overlayEl.textContent = text;
    // Restart the fade: drop the class, let the browser notice, put it back.
    overlayEl.classList.remove('is-showing');
    void overlayEl.offsetWidth;
    overlayEl.classList.add('is-showing');
  }

  return {
    unlock() {
      try {
        ctx ??= new (window.AudioContext || window.webkitAudioContext)();
        if (ctx.state === 'suspended') ctx.resume().catch(() => {});
      } catch { ctx = null; /* no Web Audio: the numbers still show */ }
    },

    // From the ride loop, with the workout runner's state, every frame.
    update(state) {
      if (!state) return;
      if (lastIndex != null && state.segmentIndex !== lastIndex) tone(GO);
      lastIndex = state.segmentIndex;
      const segment = state.currentSegment;
      if (!segment || state.isComplete || segment.duration_sec < MIN_STEP_SEC) return;
      const n = Math.ceil(state.remainingInSegmentSec);
      if (n < 1 || n > 3) return;
      const key = `${state.segmentIndex}:${n}`;
      if (key === lastKey) return;
      lastKey = key;
      flash(String(n));
      tone(BEEP);
    },

    // A new ride: nothing carried over from the last one.
    reset() {
      lastKey = null;
      lastIndex = null;
      overlayEl.classList.remove('is-showing');
    },
  };
}
