// The ball is let go about this far in front of the pitching distance's start,
// less how far behind the plate it is caught, in feet.
const SHORTER = 3;

/** Speed of a timed pitch in miles an hour, and its range for one picture either way. */
export function mph({ seconds, feet, fps = 30 }) {
  const over = (s) => ((feet - SHORTER) / s) * (3600 / 5280);
  return { value: over(seconds), low: over(seconds + 1 / fps), high: over(Math.max(0.05, seconds - 1 / fps)) };
}
