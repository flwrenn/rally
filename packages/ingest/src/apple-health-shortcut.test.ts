import { expect, test } from "vitest";
import { bridgeShortcutActions, bridgeShortcutFile } from "./apple-health-shortcut.ts";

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
    "filter.health.quantity",
    "downloadurl",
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
