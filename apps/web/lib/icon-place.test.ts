import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { placeOf, type Room, STAR } from "./icon-place";

const REM = 16;
const room = (kind: Room["kind"], width: number, height: number, at: Partial<Room> = {}): Room => {
  const { left = 0, top = 0 } = at;
  return { kind, left, top, right: left + width, bottom: top + height };
};
/** What the icon and its star cover. */
const covered = (rooms: Room[], isKey: boolean) => {
  const place = placeOf(rooms, isKey, REM);
  if (!place) return;
  const { left, top, width, star } = place;
  const out = !isKey ? 0 : star === "corner" ? 0.56 : 0.74;
  const up = isKey && star === "corner" ? 0.48 : 0;
  return { left, top: top - up * width, right: left + width * (1 + out), bottom: top + width };
};

test("the icon stands above the name, as large as the room allows", () => {
  expect(placeOf([room("stack", 100, 60)], false, REM)).toMatchObject({ width: 20, top: 36.8 });
  expect(placeOf([room("stack", 100, 22)], false, REM)).toMatchObject({ width: 16 });
  expect(placeOf([room("stack", 100, 12)], false, REM)).toBeUndefined();
});

test("a star goes to the corner of its icon, or beside it in a low room", () => {
  expect(placeOf([room("stack", 100, 40)], true, REM)).toMatchObject({ star: "corner" });
  expect(placeOf([room("stack", 100, 23)], true, REM)).toMatchObject({ star: "beside", width: 16 });
});

test("a log that its words fill leaves the icon to the plan above it", () => {
  const plan = room("stack", 100, 156);
  const full = [room("stack", 74, 3, { top: 160 }), room("line", 6, 16, { top: 180 }), plan];
  expect(placeOf(full, true, REM)?.top).toBeLessThan(156);
});

test("the icon takes the end of a line when there is no room above the name", () => {
  const minutes = room("line", 40, 15, { left: 60, top: 30 });
  expect(placeOf([room("stack", 100, 8), minutes], false, REM)).toMatchObject({
    left: 87,
    top: 31,
  });
});

test("the smallest icon waits until no room holds a larger one", () => {
  const rooms = [room("stack", 100, 18), room("stack", 100, 21, { top: 30 })];
  expect(placeOf(rooms, false, REM)).toMatchObject({ width: 16 });
  expect(placeOf(rooms.slice(0, 1), false, REM)).toMatchObject({ width: 13 });
});

test("only a name on a single line moves over for its icon", () => {
  const place = placeOf([room("lead", 60, 20, { left: 10 })], true, REM);
  expect(place).toMatchObject({ left: 10, star: "beside" });
  expect(place?.shift).toBeGreaterThan((place?.width ?? 0) * 1.74);
  expect(placeOf([room("stack", 100, 60)], true, REM)).toMatchObject({ shift: 0 });
});

test("a phone shows the icon alone and shrinks it to the box", () => {
  expect(placeOf([room("alone", 18, 80)], false, REM)).toMatchObject({ width: 16, left: 1 });
  expect(placeOf([room("alone", 11, 80)], true, REM)?.width).toBeCloseTo(11 / 1.105);
  expect(placeOf([room("alone", 18, 18.4)], true, REM)?.width).toBeCloseTo(16.4 / 1.375);
  expect(placeOf([room("alone", 5, 80)], true, REM)).toBeUndefined();
});

test("an icon and its star stay inside the room at every size", () => {
  for (const kind of ["stack", "line", "lead"] as const)
    for (const isKey of [false, true])
      for (let width = 0; width <= 140; width += 7)
        for (let height = 0; height <= 60; height += 1) {
          const free = room(kind, width, height, { left: 5, top: 3 });
          const mark = covered([free], isKey);
          if (!mark) continue;
          expect(mark.left).toBeGreaterThanOrEqual(free.left);
          expect(mark.right).toBeLessThanOrEqual(free.right + 0.001);
          expect(mark.top).toBeGreaterThanOrEqual(free.top - 0.001);
          expect(mark.bottom).toBeLessThanOrEqual(free.bottom + 0.001);
        }
});

test("twice the text size asks for twice the room", () => {
  for (const kind of ["stack", "line", "lead"] as const)
    for (let height = 5; height <= 60; height += 5) {
      const once = placeOf([room(kind, 60, height)], true, REM);
      const twice = placeOf([room(kind, 120, 2 * height)], true, 2 * REM);
      expect(twice?.width).toBe(once && 2 * once.width);
    }
});

test("the stylesheet draws the star where the icon leaves room for it", () => {
  const css = readFileSync(new URL("../app/plan.css", import.meta.url), "utf8");
  const reach = (rule: string) => {
    const [, up, out] = css.split(rule)[1]?.match(/^ { top: (.+?)%; right: -(.+?)%;/) ?? [];
    return { up: Math.max(0, -Number(up) / 100), out: Number(out) / 100 };
  };
  expect(reach("\n.layer .star")).toEqual(STAR.corner);
  expect(reach('.layer [data-star="beside"] .star')).toEqual(STAR.beside);
  expect(reach("@media (width < 64em) { .layer .star")).toEqual(STAR.alone);
});
