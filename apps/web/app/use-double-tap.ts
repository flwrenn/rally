import { useEffect, useLayoutEffect, useRef } from "react";

const DOUBLE_TAP_MS = 500;

/**
 * Quick taps belong to the control that the first one hit, as long as they land where it lay. Once
 * that tap has put another control there, as when a save takes its card away, the others are
 * dropped. The time also counts from each start and end of a save or a read, because that is when
 * the screen changes. A tap elsewhere passes, and so does the keyboard, which clicks with no
 * `detail`.
 */
export function useDoubleTap(saving: boolean, reading: boolean) {
  const first = useRef<{ control: Element; box: DOMRect; at: number }>(undefined);

  // biome-ignore lint/correctness/useExhaustiveDependencies: the time starts again when one of them changes
  useLayoutEffect(() => {
    if (first.current) first.current.at = performance.now();
  }, [saving, reading]);

  useEffect(() => {
    function onClick(event: MouseEvent) {
      const { target, clientX: x, clientY: y, timeStamp: at } = event;
      const control = target instanceof Element ? target.closest("button, label, summary") : null;
      if (control === null || event.detail === 0) return;
      const tap = first.current;
      if (tap === undefined || at - tap.at >= DOUBLE_TAP_MS || !covers(tap.box, x, y)) {
        first.current = { control, box: control.getBoundingClientRect(), at };
        return;
      }
      tap.at = at;
      if (tap.control === control) return;
      event.preventDefault();
      event.stopPropagation();
    }
    // Before anything on the page hears of the click.
    window.addEventListener("click", onClick, true);
    return () => window.removeEventListener("click", onClick, true);
  }, []);
}

function covers({ left, right, top, bottom }: DOMRect, x: number, y: number) {
  return left <= x && x <= right && top <= y && y <= bottom;
}
