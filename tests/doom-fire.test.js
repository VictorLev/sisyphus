// The Doom fire's spread: heat climbs one row a frame, cools as it goes,
// and burns out once the source row goes cold.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { spreadFire, FIRE_LEVELS } from '../frontend/js/ui/doom-fire.js';

const cols = 8;
const rows = 40;
// The bottom row at `source`, everything else cold.
function grid(source) {
  const heat = new Uint8Array(cols * rows);
  heat.fill(source, (rows - 1) * cols);
  return heat;
}
const row = (heat, y) => [...heat.slice(y * cols, (y + 1) * cols)];
// The highest row with any heat (0 is the top), or rows when all is cold.
const top = (heat) => {
  for (let y = 0; y < rows; y++) if (row(heat, y).some((h) => h)) return y;
  return rows;
};
// r = 2: one column left, no cooling. r = 1: straight up, cooled by one.
const leftNoCooling = () => 0.5;
const upCoolingOne = () => 0.25;

describe('Doom fire', () => {
  test('heat climbs a row or two per frame, not to the top at once', () => {
    // Two at most: heat moved into a column not yet spread that frame moves
    // again, as in the original.
    const heat = grid(36);
    spreadFire(heat, cols, rows, 0, leftNoCooling);
    assert.ok(top(heat) >= rows - 3, `top row ${top(heat)}`);
  });

  test('it cools as it rises, one heat per row when r is odd', () => {
    const heat = grid(36);
    for (let i = 0; i < rows; i++) spreadFire(heat, cols, rows, 0, upCoolingOne);
    assert.deepEqual(row(heat, rows - 2), Array(cols).fill(35));
    assert.deepEqual(row(heat, rows - 11), Array(cols).fill(26));
  });

  test('the wind leans it left, wrapping around the edge', () => {
    const heat = new Uint8Array(cols * rows);
    heat[(rows - 1) * cols] = 20; // one hot cell, bottom left
    spreadFire(heat, cols, rows, 0, leftNoCooling);
    assert.equal(heat[(rows - 2) * cols + cols - 1], 20);
  });

  test('Z6 burns higher than Z5', () => {
    // The mean heat halfway up, once the fire has settled.
    const midHeat = ({ source, extra }) => {
      const heat = grid(source);
      let seed = 1;
      const random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
      for (let i = 0; i < 200; i++) {
        heat.fill(source, (rows - 1) * cols);
        spreadFire(heat, cols, rows, extra, random);
      }
      return row(heat, rows / 2).reduce((a, b) => a + b, 0) / cols;
    };
    assert.ok(midHeat(FIRE_LEVELS.z6) > midHeat(FIRE_LEVELS.z5) + 5);
  });

  test('a cold source row lets the fire burn out', () => {
    const heat = grid(36);
    for (let i = 0; i < 60; i++) spreadFire(heat, cols, rows, 0, upCoolingOne);
    heat.fill(0, (rows - 1) * cols);
    for (let i = 0; i < 60; i++) spreadFire(heat, cols, rows, 0, upCoolingOne);
    assert.ok(heat.every((h) => h === 0));
  });
});
