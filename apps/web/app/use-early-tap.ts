import { type MouseEvent, useLayoutEffect, useRef } from "react";

const EARLY_MS = 400;

/**
 * Tells a tap that comes too early to be meant for a control: right after the control appeared, or
 * after a save began or ended. The second tap of a double tap can hit what has just taken the place
 * of the first control. An early tap starts the time again. The keyboard, which clicks with no
 * `detail`, is never early.
 */
export function useEarlyTap(saving = false) {
  const since = useRef(0);
  // biome-ignore lint/correctness/useExhaustiveDependencies: the time starts again with each save
  useLayoutEffect(() => {
    since.current = performance.now();
  }, [saving]);
  return ({ detail }: MouseEvent) => {
    const now = performance.now();
    const early = detail > 0 && now - since.current < EARLY_MS;
    if (early) since.current = now;
    return early;
  };
}
