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

// Unit mass, stiffness 60 and damping 20. Delay the lens picker by 300ms.
const phoneSlow = 10 - Math.sqrt(40);
const phoneFast = 10 + Math.sqrt(40);
export function phoneOffset(seconds: number) {
  if (seconds <= 0) return -1;
  if (seconds >= 1.65) return 0;
  return (phoneSlow * Math.exp(-phoneFast * seconds) - phoneFast * Math.exp(-phoneSlow * seconds)) /
    (phoneFast - phoneSlow);
}

export function clampElapsedSeconds(time: number, lastTime: number) {
  if (!lastTime || time <= lastTime) return 0;
  return (time - lastTime) / 1000;
}

export function approach(value: number, target: number, elapsed: number) {
  const difference = (value - target) * Math.exp(-elapsed * 10);
  return Math.abs(difference) < 0.0002 ? target : target + difference;
}

// Exact solution of 1.4 x'' + 20 x' + 40 (x - target) = 0. Carry velocity
// between pointer samples, even when frames arrive at different intervals.
const slowRate = (20 - Math.sqrt(176)) / 2.8;
const fastRate = (20 + Math.sqrt(176)) / 2.8;
export function tiltAxis() {
  let value = 0;
  let speed = 0;
  return (target: number, seconds: number) => {
    const offset = value - target;
    const a = (speed + fastRate * offset) / (fastRate - slowRate);
    const slowPart = a * Math.exp(-slowRate * seconds);
    const fastPart = (offset - a) * Math.exp(-fastRate * seconds);
    speed = -slowRate * slowPart - fastRate * fastPart;
    value = target + slowPart + fastPart;
    if (Math.abs(value - target) < 0.0005 && Math.abs(speed) < 0.002) {
      speed = 0;
      value = target;
    }
    return value;
  };
}
