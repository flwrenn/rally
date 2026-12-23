import { useEffect, useRef } from "react";

const SETTLE_MS = 500;

/**
 * Marks an element while what a tap in it has changed is new. A second tap can land before anyone
 * sees that another control lies there, as when a save takes its card away, so the styles let the
 * marked controls take none. A tap on them meanwhile makes them wait again. The keyboard is not
 * held back, and neither is what a tap outside the element opens in it.
 */
export function useSettling() {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    const element = ref.current;
    if (element === null) return;
    let tapped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const settle = () => {
      element.dataset.settling = "";
      clearTimeout(timer);
      timer = setTimeout(() => {
        delete element.dataset.settling;
      }, SETTLE_MS);
    };
    const onPointerDown = ({ target }: PointerEvent) => {
      tapped = target instanceof Node && element.contains(target);
      if (tapped && element.dataset.settling !== undefined) settle();
    };
    const observer = new MutationObserver((changes) => {
      const nodes = changes.flatMap((change) => [...change.addedNodes, ...change.removedNodes]);
      if (tapped && nodes.some((node) => node instanceof Element)) settle();
    });
    observer.observe(element, { childList: true, subtree: true });
    window.addEventListener("pointerdown", onPointerDown, true);
    return () => {
      observer.disconnect();
      window.removeEventListener("pointerdown", onPointerDown, true);
      clearTimeout(timer);
    };
  }, []);
  return ref;
}
