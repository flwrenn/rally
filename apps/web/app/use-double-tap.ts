import { type MouseEvent, useRef } from "react";

const DOUBLE_TAP_MS = 500;
const SAME_PLACE_PX = 16;

/**
 * A handler for the capture phase. Quick taps in one place belong to the control that the first one
 * hit. It drops the others once that tap has put another control under the finger, as when a save
 * takes its card away. So it sits on an element that outlives them. A quick tap somewhere else
 * passes, and so does the keyboard, which clicks with no `detail`.
 */
export function useDoubleTap() {
  const last = useRef<{ control: Element; x: number; y: number; at: number }>(undefined);
  return (event: MouseEvent) => {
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
  };
}
