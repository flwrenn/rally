import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { emptySession, type NewSession } from "../lib/ground";
import { SessionForm } from "./session-form";

const TODAY = "2026-03-07";

const render = (entered: Partial<NewSession> = {}) =>
  renderToStaticMarkup(
    createElement(SessionForm, {
      draft: { ...emptySession("2026-03-08", TODAY), ...entered },
      types: ["Strength", "Core"],
      saving: false,
      onChoose: () => {},
      onEnter: () => {},
      onAdd: async () => undefined,
    }),
  );
const inputs = (form: string, name: string) =>
  form.match(new RegExp(`<input [^>]*name="${name}"[^>]*>`, "g")) ?? [];

test("the tier choices are required and start without a selection", () => {
  const choices = inputs(render(), "tier");
  expect(choices).toHaveLength(3);
  for (const tier of ["key", "supporting", "optional"]) {
    expect(choices.some((choice) => choice.includes(`value="${tier}"`))).toBe(true);
  }
  expect(choices.every((choice) => choice.includes("required"))).toBe(true);
  expect(choices.join("")).not.toContain("checked");
});

test("the form asks for what a planned session needs, and starts on the day it is given", () => {
  const form = render();
  for (const name of ["date", "minutes", "sessionType"]) {
    expect(inputs(form, name)).toHaveLength(1);
    expect(inputs(form, name)[0]).toContain("required");
  }
  expect(inputs(form, "date")[0]).toContain('value="2026-03-08"');
  expect(inputs(form, "sport")).toHaveLength(4);
});

test("only another sport asks for its name", () => {
  expect(inputs(render({ sport: "gym" }), "sportName")).toHaveLength(0);
  expect(inputs(render({ sport: "other" }), "sportName")[0]).toContain("required");
});

test("the switch shows which kind of session the form is for", () => {
  const checked = (form: string) =>
    inputs(form, "kind")
      .filter((input) => input.includes("checked"))
      .map((input) => input.match(/value="(\w+)"/)?.[1]);
  expect(checked(render({ kind: "plan" }))).toEqual(["plan"]);
  expect(checked(render({ kind: "log" }))).toEqual(["log"]);
});

test("a logged session asks for effort and ratings, and never for a tier", () => {
  const form = render({ kind: "log", minutes: "55" });
  expect(inputs(form, "tier")).toHaveLength(0);
  expect(inputs(form, "effort")).toHaveLength(11);
  expect(inputs(form, "effort").every((effort) => effort.includes("required"))).toBe(true);
  expect(inputs(form, "effort").join("")).not.toContain("checked");
  for (const name of ["date", "minutes", "sessionType"]) {
    expect(inputs(form, name)[0]).toContain("required");
  }
  for (const area of ["breathing", "legs", "upperBody"]) {
    expect(inputs(form, area)[0]).not.toContain("required");
  }
  expect(form).toContain("55 min, effort blank");
});

test("a planned session has no effort to give", () => {
  const form = render({ kind: "plan" });
  expect(inputs(form, "effort")).toHaveLength(0);
  expect(inputs(form, "legs")).toHaveLength(0);
});

test("a log offers the session types of the week, and marks the chosen one", () => {
  const offered = (form: string) =>
    [...form.matchAll(/aria-pressed="(\w+)">(.*?)<\/button>/g)].map(([, on, type]) => [type, on]);
  expect(offered(render({ kind: "log", sessionType: "Core" }))).toEqual([
    ["Strength", "false"],
    ["Core", "true"],
  ]);
  expect(offered(render({ kind: "plan" }))).toEqual([]);
});
