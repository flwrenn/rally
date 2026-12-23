import { expect, test } from "vitest";
import { type Assumption, checkProposal, type Edit, TIERS } from "../index.ts";
import {
  accepted,
  bringing,
  climb,
  done,
  drop,
  first,
  giveUp,
  gym,
  move,
  propose,
  run,
  session,
  skip,
  slot,
  substitute,
  week,
  without,
  withSession,
  withSlot,
} from "../scenarios/build.ts";
import { bruteForceVerdict } from "./brute-force-checker.ts";
import { verdictText } from "./verdict-text.ts";

// Every assumption, alone and with every other one, on a small week.

const SLOTS = [
  slot("mon-one", "09:00", "11:00", run),
  slot("fri-two", "09:00", "11:00", run, gym),
  slot("sat-one", "09:00", "11:00", run),
  slot("sat-late", "15:00", "17:00", run, gym),
];

const ASSUMPTIONS: readonly Assumption[] = [
  giveUp("one"),
  giveUp("two"),
  giveUp("unknown"),
  skip("one"),
  skip("two"),
  skip("unknown"),
  without("sat-one"),
  without("sat-one", run),
  without("sat-one", gym),
  without("fri-two"),
  without("fri-two", run),
  without("sat-late"),
  without("sat-late", run),
  without("sat-new"),
  withSlot(slot("sat-new", "11:00", "13:00", run, gym)),
  withSlot(slot("sat-new", "10:30", "12:00", run)),
  withSlot(slot("sat-new", "18:00", "18:59", run)),
  withSlot(slot("mon-new", "18:00", "20:00", run)),
  withSlot(slot("sat-late", "18:00", "20:00", run)),
  withSession("extra", run, "sat-late", 60),
  withSession("extra", run, "sat-new", 60, "minutes"),
  withSession("extra", gym, "fri-two", 60),
  withSession("two", run, "sat-late", 45, "minutes"),
  withSession("extra", climb, "sat-late", 60),
  bringing(
    slot("sat-new", "18:00", "19:00", climb, run),
    withSession("extra", climb, "sat-new", 60),
  ),
  bringing(slot("fri-two", "18:00", "19:00", run), withSession("extra", run, "fri-two", 60)),
  first("strength", "sat"),
  first("endurance", "sat"),
];

const EDITS: readonly Edit[][] = [
  [],
  [drop("one")],
  [move("one", "sat-late")],
  [move("one", "sat-new")],
  [move("one", "fri-two")],
  [substitute("one", "sat-late")],
  [substitute("one", "sat-new")],
];
const BOTH_EDITS: readonly Edit[][] = [
  [drop("one"), move("two", "sat-late")],
  [move("one", "sat-new"), move("two", "sat-late")],
  [move("one", "sat-late"), move("two", "sat-new")],
];
const OTHER_EDITS: readonly Edit[][] = [[], [drop("two")], [move("two", "sat-late")]];

function compare(
  request: ReturnType<typeof week>,
  parts: { edits: Edit[]; assume: Assumption[]; lighter: boolean },
): void {
  const { proposal } = propose("", accepted(), parts);
  const engine = verdictText(checkProposal(request, proposal));
  const checker = verdictText(bruteForceVerdict(request, proposal));
  if (engine === checker) return;
  const { plan } = request;
  expect(engine, JSON.stringify({ plan, ...parts })).toBe(checker);
}

test("every assumption, with every state, mark, tier, and edit of a session", () => {
  for (const tier of TIERS) {
    for (const mark of [undefined, "fixed", "can't attend"] as const) {
      for (const state of ["ahead", "done", "missed"] as const) {
        for (const otherTier of TIERS) {
          for (const otherSport of [run, gym]) {
            const own = state === "missed" ? "mon-one" : "sat-one";
            const request = week({
              today: "fri",
              slots: SLOTS,
              plan: [
                session("one", run, own, 60, tier, mark),
                session("two", otherSport, "fri-two", 60, otherTier),
              ],
              logged: state === "done" ? [done("one", { on: "thu" })] : [],
              note: "About this week",
            });
            for (const assumption of ASSUMPTIONS) {
              for (const editOne of EDITS) {
                for (const editTwo of OTHER_EDITS) {
                  for (const lighter of [false, true]) {
                    const edits = [...editOne, ...editTwo];
                    compare(request, { edits, assume: [assumption], lighter });
                  }
                }
              }
            }
          }
        }
      }
    }
  }
});

test("every two assumptions together, in either order", () => {
  for (const tier of ["key", "optional"] as const) {
    for (const mark of [undefined, "can't attend"] as const) {
      for (const [own, otherSport] of [
        ["mon-one", run],
        ["mon-one", gym],
        ["sat-one", run],
        ["sat-one", gym],
      ] as const) {
        const request = week({
          today: "fri",
          slots: SLOTS,
          plan: [
            session("one", run, own, 60, tier, mark),
            session("two", otherSport, "fri-two", 60, "supporting"),
          ],
          note: "About this week",
        });
        for (const one of ASSUMPTIONS) {
          for (const other of ASSUMPTIONS) {
            for (const edits of [...EDITS, ...BOTH_EDITS]) {
              compare(request, { edits: [...edits], assume: [one, other], lighter: false });
            }
          }
        }
      }
    }
  }
});
