import { useEffect, useLayoutEffect, useRef } from "react";

const DOUBLE_TAP_MS = 500;
const SAME_PLACE_PX = 16;

/**
 * Quick taps in one place belong to the control that the first one hit. Once that tap has put
 * another control under the finger, as when a save takes its card away, the others are dropped.
 * `busy` says that a save or a read can still change the screen. The time counts from its end too,
 * because a disabled control hides the taps on it. A tap somewhere else passes, and so does the
 * keyboard, which clicks with no `detail`.
 */
export function useDoubleTap(busy: boolean) {
  const last = useRef<{ control: Element; x: number; y: number; at: number }>(undefined);

  useLayoutEffect(() => {
    if (!busy && last.current) last.current.at = performance.now();
  }, [busy]);

  useEffect(() => {
    function onClick(event: MouseEvent) {
      const { target, clientX: x, clientY: y, timeStamp: at } = event;
      const control = target instanceof Element ? target.closest("button, label, summary") : null;
      if (control === null || event.detail === 0) return;
      const tap = last.current;
      const again =
        tap !== undefined &&
        at - tap.at < DOUBLE_TAP_MS &&
        Math.hypot(x - tap.x, y - tap.y) < SAME_PLACE_PX;
      last.current = { control: again ? tap.control : control, x, y, at };
      if (!again || tap.control === control) return;
      event.preventDefault();
      event.stopPropagation();
    }
    // Before anything on the page hears of the click.
    window.addEventListener("click", onClick, true);
    return () => window.removeEventListener("click", onClick, true);
  }, []);
}
