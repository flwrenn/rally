import { expect, test } from "vitest";
import { z } from "zod";

test("parses", () => {
  expect(z.string().parse("a")).toBe("a");
});
