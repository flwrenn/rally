import { type MouseEvent, useRef } from "react";

const DOUBLE_TAP_MS = 500;
const SAME_PLACE_PX = 16;

/**
 * A handler for the capture phase. It drops the second tap of a double tap when the first one has
 * put another control under the finger, as when a save takes its card away. A quick tap somewhere
 * else passes, and so does the keyboard, which clicks with no `detail`.
 */
export function useDoubleTap() {
  const last = useRef<{ control: Element; x: number; y: number; at: number }>(undefined);
  return (event: MouseEvent) => {
    const { target, clientX: x, clientY: y, timeStamp: at } = event;
    const control = target instanceof Element ? target.closest("button, label, summary") : null;
    if (control === null || event.detail === 0) return;
    const tap = last.current;
    last.current = { control, x, y, at };
    if (tap === undefined || tap.control === control || at - tap.at >= DOUBLE_TAP_MS) return;
    if (Math.hypot(x - tap.x, y - tap.y) >= SAME_PLACE_PX) return;
    event.preventDefault();
    event.stopPropagation();
  };
}
