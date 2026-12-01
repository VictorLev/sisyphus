// The Z5-Z6 fire along the bottom of the ride screen, drawn the way PSX
// Doom drew its title-screen fire (as written up by Fabien Sanglard): a
// grid of heat values, 0 to 36, with a hot row along the bottom. Each frame
// every cell passes its heat to the cell above, shifted sideways and cooled
// by one and the same random number, which is what shapes the tongues of
// flame and leans them in the wind. The grid is small (one
// cell per PIXEL_CSS pixels) and shown scaled up without smoothing, for the
// chunky pixels of the original, at Doom's own pace of about 30 frames a
// second.
//
// Z5: a cooler source and extra cooling, so lower, orange flames. Z6: the
// full white-hot source and almost none, so they reach the top. Off: the
// source goes out and the flames burn down before the loop stops. Black is
// see-through on screen (the canvas is blended as light, style.css).

const PIXEL_CSS = 6; // one fire cell, in CSS pixels
const FRAME_MS = 1000 / 30;

// Black through red, orange and yellow to white: the 37 colours of the
// original palette, heat 0 to 36.
const PALETTE = [
  [7, 7, 7], [31, 7, 7], [47, 15, 7], [71, 15, 7], [87, 23, 7], [103, 31, 7], [119, 31, 7], [143, 39, 7],
  [159, 47, 7], [175, 63, 7], [191, 71, 7], [199, 71, 7], [223, 79, 7], [223, 87, 7], [223, 87, 7], [215, 95, 7],
  [215, 95, 7], [215, 103, 15], [207, 111, 15], [207, 119, 15], [207, 127, 15], [207, 135, 23], [199, 135, 23], [199, 143, 23],
  [199, 151, 31], [191, 159, 31], [191, 159, 31], [191, 167, 39], [191, 167, 39], [191, 175, 47], [183, 175, 47], [183, 183, 47],
  [183, 183, 55], [207, 207, 111], [223, 223, 159], [239, 239, 199], [255, 255, 255],
];
const MAX_HEAT = PALETTE.length - 1;

// Per level: how hot the source row is, and the chance of losing one more
// heat per row on top of the original's (half a heat per row on average).
// The flames reach about source / (0.5 + extra) rows.
export const FIRE_LEVELS = {
  z5: { source: 30, extra: 1 },
  z6: { source: MAX_HEAT, extra: 0.6 },
};

// One frame of the spread, in place, as in the original: each cell above
// the bottom row gets the heat of a cell below, with r (0-3) choosing both
// how far it shifts (two left to one right: the wind) and whether it cools
// by one. Top row first, so heat climbs one row per frame (bottom first, it
// would shoot to the top at once). Columns wrap around. random() is passed
// in so tests can make it predictable.
export function spreadFire(heat, cols, rows, extra, random = Math.random) {
  for (let x = 0; x < cols; x++) {
    for (let y = 1; y < rows; y++) {
      const value = heat[y * cols + x];
      const r = Math.floor(random() * 4);
      const tx = (x - r + 1 + cols) % cols;
      const loss = (r & 1) + (extra > 0 && random() < extra ? 1 : 0);
      heat[(y - 1) * cols + tx] = value > loss ? value - loss : 0;
    }
  }
}

export function createDoomFire(canvas) {
  const ctx = canvas.getContext('2d');
  // Each heat as one RGBA pixel, ready to copy into the image.
  const colours = new Uint32Array(PALETTE.length);
  const probe = new Uint8ClampedArray(colours.buffer);
  PALETTE.forEach(([r, g, b], i) => probe.set([r, g, b, i === 0 ? 0 : 255], i * 4));

  let cols = 0;
  let rows = 0;
  let heat = new Uint8Array(0);
  let image = null;
  let pixels = null;
  let level = null; // FIRE_LEVELS entry while burning, null once going out
  let raf = null;
  let last = 0;

  function fit() {
    const c = Math.max(1, Math.ceil(canvas.clientWidth / PIXEL_CSS));
    const r = Math.max(1, Math.ceil(canvas.clientHeight / PIXEL_CSS));
    if (c === cols && r === rows) return;
    cols = c;
    rows = r;
    canvas.width = cols;
    canvas.height = rows;
    heat = new Uint8Array(cols * rows);
    image = ctx.createImageData(cols, rows);
    pixels = new Uint32Array(image.data.buffer);
  }

  function frame(now) {
    raf = null;
    // Not on screen (the ride view is hidden): stop until set() again.
    if (canvas.getClientRects().length === 0) return;
    if (now - last >= FRAME_MS) {
      last = now;
      fit();
      const source = level ? level.source : 0;
      heat.fill(source, (rows - 1) * cols);
      spreadFire(heat, cols, rows, level ? level.extra : 1);
      let burning = source > 0;
      for (let i = 0; i < heat.length; i++) {
        pixels[i] = colours[heat[i]];
        if (heat[i]) burning = true;
      }
      ctx.putImageData(image, 0, 0);
      if (!burning) return; // burnt out
    }
    raf = requestAnimationFrame(frame);
  }

  return {
    // 'z5', 'z6', or anything else to let it burn out.
    set(name) {
      level = FIRE_LEVELS[name] ?? null;
      if (level && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) level = null;
      if (raf == null && (level || heat.some((h) => h))) raf = requestAnimationFrame(frame);
    },
  };
}
