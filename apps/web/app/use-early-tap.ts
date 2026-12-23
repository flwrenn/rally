import { type MouseEvent, useLayoutEffect, useRef } from "react";

const EARLY_MS = 400;

/** Presses that follow each other quickly are one run, wherever they land. */
const run = { beganAt: 0, lastAt: Number.NEGATIVE_INFINITY, pressed: false };

if (typeof window !== "undefined") {
  const onPointer = ({ type, timeStamp }: PointerEvent) => {
    if (type === "pointerdown" && timeStamp - run.lastAt >= EARLY_MS) run.beganAt = timeStamp;
    run.lastAt = timeStamp;
    run.pressed = type !== "pointercancel";
  };
  for (const type of ["pointerdown", "pointerup", "pointercancel"] as const) {
    window.addEventListener(type, onPointer, true);
  }
  // After every handler of the click. An assistive tool can click with no press before it.
  const endPress = () => {
    run.pressed = false;
  };
  window.addEventListener("click", () => setTimeout(endPress), true);
}

/**
 * Tells a tap that is not meant for a control. Its run began before the control had been there for
 * a moment, or before a save that began or ended was a moment ago. The second tap of a double tap
 * can hit what has just taken the place of the first control, and a browser reports it only when
 * the finger is lifted. The keyboard, which clicks with no `detail`, is never early.
 */
export function useEarlyTap(saving = false) {
  const since = useRef(0);
  // biome-ignore lint/correctness/useExhaustiveDependencies: the time starts again with each save
  useLayoutEffect(() => {
    since.current = performance.now();
  }, [saving]);
  return ({ detail }: MouseEvent) => {
    const beganAt = run.pressed ? run.beganAt : performance.now();
    return detail > 0 && beganAt - since.current < EARLY_MS;
  };
}
