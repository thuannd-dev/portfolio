// Unit mass, stiffness 80 and damping 20. Evaluate the spring directly
// so that opening the lid takes the same time at any frame rate.
const slow = 10 - Math.sqrt(20);
const fast = 10 + Math.sqrt(20);

export function lidAngle(seconds: number) {
  if (seconds >= 1.25) return 0;
  const remaining = (fast * Math.exp(-slow * seconds) - slow * Math.exp(-fast * seconds)) /
    (fast - slow);
  return remaining * Math.PI / 2;
}

export function approach(value: number, target: number, elapsed: number) {
  const difference = (value - target) * Math.exp(-elapsed * 10);
  return Math.abs(difference) < 0.0002 ? target : target + difference;
}
