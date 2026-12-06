// Time signatures ("meters") and where their accents fall.

export const COMMON_METERS = ['2/4', '3/4', '4/4', '5/4', '6/8', '7/8', '9/8', '12/8'];
export const DEFAULT_METER = '4/4';

export function meterOf(num, den) {
  return `${num}/${den}`;
}

export function parseMeter(meter) {
  const [num, den] = String(meter).split('/').map(Number);
  return { num: num || 4, den: den || 4 };
}

// How the beats of a bar group together. Each group starts with an accent.
// 6/8 = 3+3, 7/8 = 2+2+3, 5/4 = 3+2, 4/4 = 2+2, 3/4 = 3.
export function beatGroups(num, den) {
  if (den >= 8 && num % 3 === 0 && num > 3) return Array(num / 3).fill(3);
  if (num === 7) return [2, 2, 3];
  if (num === 5) return [3, 2];
  if (num === 4) return [2, 2];
  if (num % 2 === 0 && num > 4) return Array(num / 2).fill(2);
  return [num];
}

// Loudness factor for step `stepIndex` of `stepCount` steps in a bar of
// num/den: downbeat 1, group starts strong, other beats medium, offbeats soft.
export function metricAccent(stepIndex, stepCount, num = 4, den = 4) {
  if (stepIndex == null || !stepCount) return 1;
  if (stepIndex === 0) return 1;
  const pos = (stepIndex * num) / stepCount; // in beats of 1/den
  const onBeat = Math.abs(pos - Math.round(pos)) < 1e-6;
  if (!onBeat) return 0.76;
  let start = 0;
  for (const g of beatGroups(num, den)) {
    if (Math.round(pos) === start) return 0.92;
    start += g;
  }
  return 0.85;
}
