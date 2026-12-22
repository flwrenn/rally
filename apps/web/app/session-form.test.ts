import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { emptySession, type NewSession } from "../lib/ground";
import { SessionForm } from "./session-form";

const render = (entered: Partial<NewSession> = {}) =>
  renderToStaticMarkup(
    createElement(SessionForm, {
      draft: { ...emptySession("2026-03-08"), ...entered },
      saving: false,
      onDraft: () => {},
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
