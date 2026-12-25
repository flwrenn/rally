import { expect, test } from "./week";

test("fails on purpose, to see what CI keeps", async ({ rally }) => {
  await rally.open();
  await expect(rally.text("no such words")).toBeVisible({ timeout: 500 });
});
