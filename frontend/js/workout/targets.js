// Library workouts give each segment's target as a percentage of FTP
// (`target_ftp_pct`) so one workout fits every rider. Everything downstream —
// the runner, ERG, the live screen, the charts — works in watts, so the
// conversion happens once, at the edge: when a ride starts (with the rider's
// FTP then) and when a past ride's targets are drawn (with the FTP it was
// ridden at). Segments already in watts pass through untouched.
//
// Intensity scales every target for one ride (0.7 to 2: 70 % to 200 %), for
// a day the rider wants to go easier or harder than the workout says. At 1,
// watt targets are kept exactly as typed.

// The profile's default FTP, used if a rider has cleared theirs.
export const FALLBACK_FTP = 200;

export const MIN_INTENSITY = 0.7;
export const MAX_INTENSITY = 2;

export function resolveTargets(structure, ftp, intensity = 1) {
  const base = ftp > 0 ? ftp : FALLBACK_FTP;
  const scale = intensity > 0 ? Math.max(MIN_INTENSITY, Math.min(MAX_INTENSITY, intensity)) : 1;
  return structure.map((segment) => {
    if (segment.target_ftp_pct == null) {
      if (scale === 1 || segment.target_watts == null) return segment;
      return { ...segment, target_watts: Math.round(segment.target_watts * scale) };
    }
    const { target_ftp_pct, ...rest } = segment;
    return { ...rest, target_watts: Math.round((target_ftp_pct / 100) * base * scale) };
  });
}
