// How hard a workout is: easy, medium or hard. The library sets each of its
// workouts' level by hand (library.json); a rider's own workout gets one
// from its targets:
//   hard   6 min or more above 105 % FTP, 20 min or more at 95 % or above,
//          or an overall intensity of 85 % or more
//   easy   nothing above 80 % FTP, and no longer than 90 minutes
//   medium anything else
// Watt targets need the rider's FTP to say; without one, medium.

export const LEVELS = ['easy', 'medium', 'hard'];

export function computeLevel(structure, ftp) {
  const fraction = (seg) => (seg.target_ftp_pct != null
    ? seg.target_ftp_pct / 100
    : ftp > 0 && seg.target_watts != null ? seg.target_watts / ftp : null);
  if (!structure?.length || structure.some((seg) => fraction(seg) == null)) return 'medium';
  const totalSec = structure.reduce((sum, seg) => sum + seg.duration_sec, 0);
  const secAbove = (f) => structure.reduce((sum, seg) => sum + (fraction(seg) >= f ? seg.duration_sec : 0), 0);
  // Like an intensity factor: the root of the time-weighted mean of squares.
  const intensity = Math.sqrt(structure.reduce((sum, seg) => sum + seg.duration_sec * fraction(seg) ** 2, 0) / totalSec);
  const peak = Math.max(...structure.map(fraction));
  if (secAbove(1.05) >= 360 || secAbove(0.95) >= 1200 || intensity >= 0.85) return 'hard';
  if (peak <= 0.8 && totalSec <= 90 * 60) return 'easy';
  return 'medium';
}

// A workout's level: the library's, else worked out from its targets.
export function levelOf(workout, ftp) {
  return LEVELS.includes(workout.level) ? workout.level : computeLevel(workout.structure, ftp);
}
