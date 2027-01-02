/** Numbers that look random and are the same for the same seed. */
export function drawsFrom(seed: number) {
  let state = (Math.imul(seed, 2_654_435_761) ^ 0x5bd1e995) >>> 0;
  const upTo = (below: number) => {
    state = (Math.imul(state ^ (state >>> 13), 1_540_483_477) + 0x6d2b79f5) >>> 0;
    return ((state ^ (state >>> 16)) >>> 0) % below;
  };
  const pick = <T>(list: readonly T[]): T => list[upTo(list.length)] as T;
  return { upTo, pick, chance: (percent: number) => upTo(100) < percent };
}
