import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolveTargets, FALLBACK_FTP } from '../frontend/js/workout/targets.js';
import { toPercentOfFtp, validateStructure } from '../backend/src/workout-structure.js';
import { WorkoutRunner } from '../frontend/js/workout/runner.js';
import { LEVELS, computeLevel, levelOf } from '../frontend/js/workout/level.js';

const library = JSON.parse(readFileSync(new URL('../backend/src/db/library.json', import.meta.url), 'utf8'));

describe('% FTP targets', () => {
  test('convert to watts at the given FTP, rounded', () => {
    const out = resolveTargets([
      { duration_sec: 60, target_ftp_pct: 90, label: 'SS' },
      { duration_sec: 30, target_ftp_pct: 125, label: 'On', grade_percent: 3 },
    ], 247);
    assert.deepEqual(out, [
      { duration_sec: 60, target_watts: 222, label: 'SS' },
      { duration_sec: 30, target_watts: 309, label: 'On', grade_percent: 3 },
    ]);
  });

  test('leave watt targets exactly as typed', () => {
    const seg = { duration_sec: 60, target_watts: 173, label: 'Mine' };
    assert.equal(resolveTargets([seg], 300)[0], seg);
  });

  test('scale by the intensity chosen for the ride, % FTP and watt targets alike', () => {
    const out = resolveTargets([
      { duration_sec: 60, target_ftp_pct: 125, label: 'On' },
      { duration_sec: 60, target_watts: 173, label: 'Mine' },
    ], 200, 1.1);
    assert.deepEqual(out.map((s) => s.target_watts), [275, 190]);
  });

  test('keep the intensity between 70 % and 200 %', () => {
    const seg = [{ duration_sec: 60, target_ftp_pct: 100, label: 'x' }];
    assert.equal(resolveTargets(seg, 200, 0.2)[0].target_watts, 140);
    assert.equal(resolveTargets(seg, 200, 5)[0].target_watts, 400);
    assert.equal(resolveTargets(seg, 200, NaN)[0].target_watts, 200);
  });

  test('fall back to the default FTP when none is set', () => {
    const [seg] = resolveTargets([{ duration_sec: 60, target_ftp_pct: 50, label: 'x' }], null);
    assert.equal(seg.target_watts, FALLBACK_FTP / 2);
  });

  test('watts saved through the API become % of FTP that ride at the same watts', () => {
    // The server stores % FTP; the browser turns it back into watts at ride
    // start. At the FTP used for the conversion, nothing may change.
    for (const ftp of [150, 213, 280, 333]) {
      const watts = [{ duration_sec: 60, target_watts: 187, label: 'a' }, { duration_sec: 60, target_watts: 95, label: 'b' }];
      const pct = toPercentOfFtp(watts, ftp);
      assert.ok(pct.every((s) => s.target_watts === undefined && typeof s.target_ftp_pct === 'number'));
      assert.deepEqual(resolveTargets(pct, ftp).map((s) => s.target_watts), [187, 95], `at FTP ${ftp}`);
    }
  });
});

describe('the built-in library', () => {
  test('has 10-60 valid workouts with unique keys, all in % FTP and levelled', () => {
    assert.ok(library.length >= 10 && library.length <= 60, `${library.length} workouts`);
    assert.ok(library.every((w) => LEVELS.includes(w.level)), 'every one easy, medium or hard');
    assert.equal(new Set(library.map((w) => w.key)).size, library.length);
    for (const workout of library) {
      assert.equal(validateStructure(workout.structure), null, workout.key);
      assert.ok(workout.structure.every((s) => s.target_watts === undefined && s.target_ftp_pct > 0), workout.key);
    }
  });

  test('covers recovery through a ramp test, with some short options', () => {
    const minutes = (w) => w.structure.reduce((sum, s) => sum + s.duration_sec, 0) / 60;
    const peak = (w) => Math.max(...w.structure.map((s) => s.target_ftp_pct));
    assert.ok(library.some((w) => peak(w) <= 55), 'a recovery ride');
    assert.ok(library.some((w) => peak(w) >= 110 && peak(w) <= 130), 'VO2max work');
    assert.ok(library.some((w) => /ramp/i.test(w.name)), 'a ramp test');
    // Plenty for a short day, across the zones.
    const short = library.filter((w) => minutes(w) <= 30);
    assert.ok(short.length >= 10, 'short sessions');
    assert.ok(short.some((w) => peak(w) >= 150), 'a short anaerobic one');
    assert.ok(short.some((w) => peak(w) >= 95 && peak(w) <= 110), 'a short threshold one');
    // ...and for a long one.
    const long = library.filter((w) => minutes(w) >= 60);
    assert.ok(long.length >= 8, 'long sessions');
    assert.ok(long.some((w) => minutes(w) >= 120), 'a two-hour ride');
    assert.ok(long.some((w) => w.structure.some((s) => s.grade_percent > 0)), 'a long one with climbs');
    // Hard ones at every length: at least 5 short, 5 medium and 5 long.
    const hard = library.filter((w) => w.level === 'hard');
    assert.ok(hard.filter((w) => minutes(w) <= 30).length >= 5, 'short and hard');
    assert.ok(hard.filter((w) => minutes(w) > 30 && minutes(w) <= 60).length >= 5, 'medium and hard');
    assert.ok(hard.filter((w) => minutes(w) > 60).length >= 5, 'long and hard');
  });

  test('every workout runs start to finish once resolved', () => {
    for (const workout of library) {
      const runner = new WorkoutRunner(resolveTargets(workout.structure, 250));
      runner.start(0);
      const state = runner.tick(runner.totalDurationSec * 1000 + 1);
      assert.equal(state.isComplete, true, workout.key);
      assert.ok(runner.segments.every((s) => Number.isInteger(s.target_watts)), workout.key);
    }
  });
});

describe('workout levels', () => {
  const seg = (min, pct) => ({ duration_sec: min * 60, target_ftp_pct: pct, label: 'x' });

  test('an easy spin, a tempo ride and intervals', () => {
    assert.equal(computeLevel([seg(10, 50), seg(30, 70), seg(5, 45)]), 'easy');
    assert.equal(computeLevel([seg(10, 55), seg(20, 85), seg(5, 45)]), 'medium');
    assert.equal(computeLevel([seg(10, 55), ...Array(6).fill(seg(1, 120)), seg(5, 45)]), 'hard', '6 min above 105 %');
    assert.equal(computeLevel([seg(10, 55), seg(20, 96), seg(5, 45)]), 'hard', '20 min at threshold');
  });

  test('long and gentle is medium, not easy', () => {
    assert.equal(computeLevel([seg(120, 65)]), 'medium');
  });

  test('watt targets need the FTP; without one, medium', () => {
    const watts = [{ duration_sec: 1800, target_watts: 300, label: 'x' }];
    assert.equal(computeLevel(watts, 250), 'hard');
    assert.equal(computeLevel(watts, null), 'medium');
  });

  test('the library\'s own level wins over the computed one', () => {
    const w = { level: 'easy', structure: [seg(30, 100)] };
    assert.equal(levelOf(w), 'easy');
    assert.equal(levelOf({ level: null, structure: w.structure }), 'hard');
  });

  test('the server and the browser agree on the levels', async () => {
    const { LEVELS: serverLevels } = await import('../backend/src/db/library.js');
    assert.deepEqual(serverLevels, LEVELS);
  });
});
