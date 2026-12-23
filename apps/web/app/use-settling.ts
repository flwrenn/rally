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
      if (tapped && changes.some(movesControls)) settle();
    });
    // A move of the plan can change only which log is pressed, and the words above the logs.
    observer.observe(element, {
      childList: true,
      subtree: true,
      attributeFilter: ["aria-pressed"],
    });
    window.addEventListener("pointerdown", onPointerDown, true);
    return () => {
      observer.disconnect();
      window.removeEventListener("pointerdown", onPointerDown, true);
      clearTimeout(timer);
    };
  }, []);
  return ref;
}

/** Whether a change can put another control under the finger. The nutrition totals have their own place. */
function movesControls({ type, target, addedNodes, removedNodes }: MutationRecord) {
  const nodes = type === "attributes" ? [target] : [...addedNodes, ...removedNodes];
  return nodes.some((node) => node instanceof Element && !isFood(node) && !isFood(target));
}

const isFood = (node: Node) => node instanceof Element && node.closest(".food") !== null;
