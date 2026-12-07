// This script turns (user, day) into two repeatable random-looking numbers in [0, 1).

// Contract:  blurUnits(userId, day) -> [u1, u2], each in [0, 1)
//   - same inputs  -> same outputs (so repeated searches can't average the blur away)
//   - different user or day -> unrelated outputs
//   - u1 and u2 are used for the angle and the distance of the offset

const SECRET = 'dec399';

// Temp: FNV-1a + mulberry32; Ideally, this should be changed to SHA-256 later
// (but technically since we are not releasing it...)
// It's still a good practice to *try* to implemet it nevertheless.

function fnv1a(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function mulberry32(a) {
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function blurUnits(userId, day = 0) {
  const rng = mulberry32(fnv1a(`${SECRET}:${userId}:${day}`));
  return [rng(), rng()];
}
