import { expect, test } from "vitest";
import {
  bridgeShortcutActions,
  bridgeShortcutFile,
  historyTypes,
  trialLimit,
} from "./apple-health-shortcut.ts";

const types = [
  { type: "Protein", limit: 5 },
  { type: "Heart Rate", limit: 100 },
];

function identifiers(actions: unknown): string[] {
  return (actions as { WFWorkflowActionIdentifier: string }[]).map((action) =>
    action.WFWorkflowActionIdentifier.replace("is.workflow.actions.", ""),
  );
}

test("the shortcut posts a start, then reads and posts each type in order, then an end", () => {
  expect(identifiers(bridgeShortcutActions({ types }))).toEqual([
    "gettext",
    "setvariable",
    "gettext",
    "setvariable",
    "date",
    "format.date",
    "setvariable",
    "downloadurl",
    "date",
    "filter.health.quantity",
    "downloadurl",
    "date",
    "filter.health.quantity",
    "downloadurl",
    "downloadurl",
  ]);

  const file = bridgeShortcutFile({ types });
  expect(file).toContain("<string>Protein\nHeart Rate</string>");
  expect(file.indexOf("<string>Protein</string>")).toBeLessThan(
    file.indexOf("<string>Heart Rate</string>"),
  );
});

function postFields(action: unknown) {
  type Field = { WFKey: { Value: { string: string } }; WFValue: { Value: unknown } };
  type Dictionary = { Value: { WFDictionaryFieldValueItems: Field[] } };
  const post = action as { WFWorkflowActionParameters: { WFJSONValues: Dictionary } };
  const items = post.WFWorkflowActionParameters.WFJSONValues.Value.WFDictionaryFieldValueItems;
  return new Map(items.map(({ WFKey, WFValue }) => [WFKey.Value.string, WFValue.Value]));
}

test("each data post uses its own read date and the limit in the Health query", () => {
  const actions = bridgeShortcutActions({ types });
  const dates = new Set<string>();
  for (const [index, entry] of types.entries()) {
    const offset = 8 + index * 3;
    const date = actions[offset] as { WFWorkflowActionParameters: { UUID: string } };
    const uuid = date.WFWorkflowActionParameters.UUID;
    dates.add(uuid);
    expect(actions[offset + 1]).toMatchObject({
      WFWorkflowActionParameters: { WFContentItemLimitNumber: entry.limit },
    });
    const fields = postFields(actions[offset + 2]);
    expect(fields.get("limit")).toMatchObject({ string: String(entry.limit) });
    expect(fields.get("readAt")).toMatchObject({
      attachmentsByRange: {
        "{0, 1}": {
          OutputUUID: uuid,
          Aggrandizements: [{ WFDateFormatStyle: "ISO 8601", WFISO8601IncludeTime: true }],
        },
      },
    });
  }
  expect(dates.size).toBe(types.length);
});

test("only the exact trial type lists identify the limits of older shortcuts", () => {
  const first = [
    "Dietary Calories",
    "Carbohydrates",
    "Protein",
    "Total Fat",
    "Saturated Fat",
    "Fiber",
    "Sugar",
    "Sodium",
    "Flights Climbed",
    "Walking + Running Distance",
    "Active Calories",
    "Resting Calories",
    "Steps",
  ];
  const second = [...first, "Heart Rate"];
  expect(trialLimit(first, "Protein")).toBe(200);
  expect(trialLimit(first, "Steps")).toBe(1000);
  expect(trialLimit(first, "Heart Rate")).toBeUndefined();
  expect(trialLimit(second, "Flights Climbed")).toBe(50);
  expect(trialLimit(second, "Walking + Running Distance")).toBe(150);
  expect(trialLimit(second, "Heart Rate")).toBe(1000);
  expect(trialLimit([...second].reverse(), "Protein")).toBeUndefined();
  expect(trialLimit([...first, "Other"], "Protein")).toBeUndefined();
});

test("the history shortcut reads nutrition only, far past the daily limits", () => {
  expect(historyTypes.map(({ type }) => type)).toEqual([
    "Dietary Calories",
    "Carbohydrates",
    "Protein",
    "Total Fat",
    "Saturated Fat",
    "Fiber",
    "Sugar",
    "Sodium",
  ]);
  expect(new Set(historyTypes.map(({ limit }) => limit))).toEqual(new Set([20_000]));
});

test("a file generated without a URL and a token carries placeholders for both", () => {
  const file = bridgeShortcutFile({ types });

  expect(file).toContain("PASTE THE BRIDGE URL HERE");
  expect(file).toContain("PASTE THE BRIDGE TOKEN HERE");
});

test("the same types give the same file", () => {
  expect(bridgeShortcutFile({ types })).toBe(bridgeShortcutFile({ types }));
});

test("text is escaped for the property list", () => {
  expect(bridgeShortcutFile({ types, url: "https://rally.test/?a=1&b=<2>" })).toContain(
    "<string>https://rally.test/?a=1&amp;b=&lt;2&gt;</string>",
  );
});
