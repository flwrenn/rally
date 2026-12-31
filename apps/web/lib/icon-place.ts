/**
 * A part of a layer that its words leave free, in pixels from the top left corner of the layer.
 *
 * - `stack` lies above the name, or on the plan above a log.
 * - `line` is the rest of a line of words.
 * - `lead` is what a single line can give to an icon before its name.
 * - `alone` is a whole box without words, on a phone.
 */
export type Room = Edges & ({ kind: "alone" } | { kind: "stack" | "line" | "lead" });

export type Edges = { left: number; right: number; top: number; bottom: number };

export type Place = {
  left: number;
  top: number;
  width: number;
  star: "corner" | "beside";
  /** How far the name moves over for the icon. */
  shift: number;
};

/** How far a star reaches past its icon, in widths of the icon. The rules in plan.css say the same. */
export const STAR = {
  corner: { up: 0.48, out: 0.56 },
  beside: { up: 0, out: 0.74 },
  alone: { up: 0.375, out: 0.105 },
};

/** Icon widths in rem, the best first. The last is for a layer with no room for a better one. */
const WIDTHS = { stack: [1.25, 1, 0.8125], line: [0.8125], lead: [1.125, 1, 0.8125] };
const LAST = 0.8125;

/** Smaller than this, a drawing cannot be told from another. */
const LEAST = 6;

/** The first room that holds the icon, with its star for a Key session. The words never move for it. */
export function placeOf(rooms: readonly Room[], isKey: boolean, rem: number): Place | undefined {
  for (const last of [false, true]) {
    for (const room of rooms) {
      const place =
        room.kind === "alone" ? fitAlone(room, isKey, rem) : fit(room, isKey, rem, last);
      if (place) return place;
    }
  }
}

type Beside = Exclude<Room, { kind: "alone" }>;

function fit(room: Beside, isKey: boolean, rem: number, last: boolean): Place | undefined {
  const { kind, left, right, top, bottom } = room;
  for (const star of kind === "stack" ? (["corner", "beside"] as const) : (["beside"] as const)) {
    for (const size of WIDTHS[kind]) {
      if ((size === LAST) !== last) continue;
      const width = size * rem;
      const wide = width * (isKey ? 1 + STAR[star].out : 1);
      const high = width * (isKey ? 1 + STAR[star].up : 1);
      const gap = kind === "line" ? 0.2 * rem : kind === "lead" ? 0.35 * rem : 0;
      // A stack keeps clear of the words below it and of the edge above it.
      const spare = kind === "stack" ? 0.3 * rem : 0;
      if (wide + gap > right - left || high + spare > bottom - top) continue;
      const middle = (top + bottom - width) / 2;
      return {
        width,
        star,
        left: kind === "line" ? right - wide : left,
        top: kind === "stack" ? bottom - 0.2 * rem - width : middle,
        shift: kind === "lead" ? wide + gap : 0,
      };
    }
  }
}

/** Without words the icon is as large as the box allows, up to 1rem, and stands at the bottom. */
function fitAlone(room: Edges, isKey: boolean, rem: number): Place | undefined {
  const { up, out } = isKey ? STAR.alone : { up: 0, out: 0 };
  const spare = 0.125 * rem;
  const wide = room.right - room.left;
  const width = Math.min(rem, wide / (1 + out), (room.bottom - room.top - spare) / (1 + up));
  if (width < LEAST) return;
  return {
    width,
    star: "corner",
    left: room.left + (wide - width * (1 + out)) / 2,
    top: room.bottom - spare - width,
    shift: 0,
  };
}
