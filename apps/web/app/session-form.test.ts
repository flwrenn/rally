import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { SessionForm } from "./session-form";

test("the tier choices are required and start without a selection", () => {
  const form = renderToStaticMarkup(
    createElement(SessionForm, {
      date: "2026-03-08",
      saving: false,
      notice: undefined,
      onAdd: async () => true,
    }),
  );
  const choices = form.match(/<input [^>]*name="tier"[^>]*>/g) ?? [];
  expect(choices).toHaveLength(3);
  for (const tier of ["key", "supporting", "optional"]) {
    expect(choices.some((choice) => choice.includes(`value="${tier}"`))).toBe(true);
  }
  expect(choices.join("")).toContain("required");
  expect(choices.join("")).not.toContain("checked");
});
