import { expect, test } from "./week";

test("a planned session is logged", async ({ rally, week }) => {
  await rally.planned(week.tue, "Easy run", 40);
  await rally.open();

  await rally.press(rally.session("Easy run"));
  await rally.enterLog(35, 3);
  await rally.press(rally.button("Save log"));
  await expect(rally.text("Session logged.")).toBeVisible();

  await rally.expectSaved(`${week.tue.name}: Easy run, 35 of 40 min, effort 3, Trail running`);
});
