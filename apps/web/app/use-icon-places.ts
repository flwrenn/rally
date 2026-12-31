import { type RefObject, useEffect, useLayoutEffect } from "react";
import { type Edges, placeOf, type Room } from "../lib/icon-place";

/**
 * Puts the sport icon of each layer where its words leave room. A stylesheet cannot tell how long a
 * name is or where a line breaks, so the words are measured once they are laid out.
 */
export function useIconPlaces(week: RefObject<HTMLElement | null>) {
  useLayoutEffect(() => {
    if (week.current) placeIcons(week.current);
  });
  useEffect(() => {
    const element = week.current;
    if (!element) return;
    const place = () => placeIcons(element);
    const resized = new ResizeObserver(place);
    resized.observe(element);
    // The layers can change their width while the week keeps its own.
    window.addEventListener("resize", place);
    // The words are wider or narrower once their font has loaded. Safari sends no "loadingdone".
    document.fonts.addEventListener("loadingdone", place);
    document.fonts.ready.then(place);
    return () => {
      resized.disconnect();
      window.removeEventListener("resize", place);
      document.fonts.removeEventListener("loadingdone", place);
    };
  }, [week]);
}

export function placeIcons(week: HTMLElement) {
  const rem = Number.parseFloat(getComputedStyle(document.documentElement).fontSize);
  const layers = Array.from(week.querySelectorAll<HTMLElement>(".layer"), (layer) => ({
    icon: layer.querySelector<HTMLElement>(".sport-icon"),
    name: layer.querySelector<HTMLElement>(".words b"),
    layer,
  }));
  for (const { name } of layers) if (name) name.style.marginLeft = "";
  // Reads everything before the first write, so the browser lays the week out once.
  const places = layers.map(({ layer, icon }) =>
    icon ? placeOf(roomsOf(layer, rem), icon.querySelector(".star") !== null, rem) : undefined,
  );
  layers.forEach(({ icon, name }, index) => {
    if (!icon) return;
    const place = places[index];
    icon.style.display = place ? "block" : "";
    if (!place) return;
    icon.style.left = `${place.left}px`;
    icon.style.top = `${place.top}px`;
    icon.style.width = `${place.width}px`;
    icon.dataset.star = place.star;
    if (name && place.shift > 0) name.style.marginLeft = `${place.shift}px`;
  });
}

/** What the words of a layer leave free, the best room first. */
function roomsOf(layer: HTMLElement, rem: number): Room[] {
  const words = layer.querySelector<HTMLElement>(".words");
  const name = words?.querySelector<HTMLElement>("b");
  const minutes = words?.querySelector<HTMLElement>(".full");
  const short = words?.querySelector<HTMLElement>(".short");
  if (!words || !name || !minutes || !short) return [];
  const edges = edgesIn(layer);
  const inside = insideOf(layer, edges);
  const plan = layer.querySelector<HTMLElement>(".box-planned");
  const log = layer.querySelector<HTMLElement>(".box-logged");
  const box = log ?? plan ?? words;
  /** The part of the plan that its log leaves. */
  const rest = plan && log && restOf(inside(plan), edges(log));
  if (matchMedia("(width < 64em)").matches) {
    // By the whole height, so an icon does not go when its session opens and the outline thickens.
    const high = ({ top, bottom }: Edges) => bottom - top >= 1.25 * rem;
    const rooms = high(edges(box)) ? [inside(box)] : [];
    if (rest && high({ ...rest, top: edges(plan).top })) rooms.push(rest);
    return rooms.map((room) => ({ kind: "alone", ...room }));
  }
  const start = log ? edges(log).left + 0.3 * rem : 0;
  const onPlan: Room[] = rest ? [{ kind: "stack", ...rest, left: start }] : [];
  if (words.getClientRects().length === 0) return onPlan;

  const around = edges(words);
  const { paddingRight, columnGap } = getComputedStyle(words);
  const first = edges(name);
  /** A log too low for its words has them on the plan above it. */
  const above = rest && around.bottom < edges(box).top + 1 ? rest : undefined;
  const host = above ?? inside(box);
  const right = Math.min(around.right - Number.parseFloat(paddingRight), host.right - 0.2 * rem);
  const over: Room = { kind: "stack", left: first.left, right, top: host.top, bottom: first.top };
  if (short.getClientRects().length > 0) {
    const middle = (first.top + first.bottom) / 2;
    const half = Math.min(middle - host.top, host.bottom - middle);
    const end = linesOf(name, first).at(-1)?.right ?? first.right;
    // One pixel spare, because the layout gives its positions in whole ones.
    const free = edges(short).left - Number.parseFloat(columnGap) - end - 1;
    const lead: Room = {
      kind: "lead",
      left: first.left,
      right: first.left + free,
      top: middle - half,
      bottom: middle + half,
    };
    return above ? [over, lead] : [lead, ...onPlan];
  }
  const lines = [...linesOf(name, first), ...linesOf(minutes, edges(minutes))].reverse();
  const ends = lines.map((line): Room => ({ kind: "line", ...line, left: line.right, right }));
  return [over, ...ends, ...onPlan];
}

/** Down to the log, or to the outline of an open session when the log is thinner. */
const restOf = (plan: Edges, log: Edges): Edges => ({
  ...plan,
  bottom: Math.min(plan.bottom, log.top),
});

/**
 * Where a box lies in its layer. The columns lean and their words stand upright, so the sides come
 * from the layout, before the lean. The heights do not change with it.
 */
function edgesIn(layer: HTMLElement) {
  const origin = layer.getBoundingClientRect().top;
  return (box: HTMLElement): Edges => {
    let left = box.offsetLeft;
    for (let at = box.offsetParent; at instanceof HTMLElement && at !== layer; at = at.offsetParent)
      left += at.offsetLeft + at.clientLeft;
    const { top, bottom } = box.getBoundingClientRect();
    return { left, right: left + box.offsetWidth, top: top - origin, bottom: bottom - origin };
  };
}

/** The room of a box inside its border, and inside the thick outline while its session is open. */
function insideOf(layer: HTMLElement, edges: (box: HTMLElement) => Edges) {
  const open = layer.querySelector("button[aria-current]");
  const outline = open ? Number.parseFloat(getComputedStyle(open, "::after").borderTopWidth) : 0;
  const height = layer.getBoundingClientRect().height;
  return (box: HTMLElement): Edges => {
    const { left, right, top, bottom } = edges(box);
    const border = Number.parseFloat(getComputedStyle(box).borderTopWidth);
    return {
      // The outline stands at the edge of the layer, and a log starts further in.
      left: Math.max(left + border, outline),
      right: right - Math.max(border, outline),
      top: Math.max(top + border, outline),
      bottom: Math.min(bottom - border, height - outline),
    };
  };
}

/** The lines of a text that show. */
function linesOf(text: HTMLElement, { left, right }: Edges): Edges[] {
  const layer = text.closest(".layer");
  const range = document.createRange();
  range.selectNodeContents(text);
  const shown = text.getBoundingClientRect();
  const origin = layer?.getBoundingClientRect().top ?? 0;
  const lines = new Map<number, { from: number; to: number; top: number; bottom: number }>();
  for (const part of range.getClientRects()) {
    if (part.bottom > shown.bottom + 1) continue;
    const key = Math.round(part.top);
    const line = lines.get(key);
    lines.set(key, {
      from: Math.min(part.left, line?.from ?? part.left),
      to: Math.max(part.right, line?.to ?? part.right),
      top: part.top,
      bottom: part.bottom,
    });
  }
  const cut = text.scrollHeight > text.clientHeight + 1;
  /** The "…" of a cut text is not in its lines, and is never wider than this. */
  const dots = Number.parseFloat(getComputedStyle(text).fontSize);
  return [...lines.values()].map(({ from, to, top, bottom }, index, all) => ({
    left,
    right: Math.min(right, left + to - from + (cut && index === all.length - 1 ? dots : 0)),
    top: top - origin,
    bottom: bottom - origin,
  }));
}
