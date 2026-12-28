import { expect, test } from "./week";

test("a planned session is logged", async ({ rally, week }) => {
  await rally.planned(week.tue, "Easy run", 40);
  await rally.open();

  await rally.press(rally.session("Easy run"));
  await rally.enterLog(35, 3);
  await rally.press(rally.button("Save log"));
  await expect(rally.text("Session logged.")).toBeVisible();

  await rally.expectSaved(`${week.tue.name}: Easy run, 35 of 40 min, effort 3, Trail running`);
  // A log of another day would name it here.
  await rally.press(rally.session("Easy run"));
  await expect(rally.ground(week.tue).getByRole("definition")).toHaveText(["35 min", "3 of 10"]);
});

test("another attempt takes the plan, and the first log stays", async ({ rally, week }) => {
  await rally.logged(await rally.planned(week.tue, "Hill repeats", 50), 10, 2);
  await rally.open();

  await rally.press(rally.session("Hill repeats"));
  await rally.press(rally.button("Log another attempt"));
  await rally.enterLog(45, 7);
  await rally.press(rally.button("Save log"));
  await expect(rally.text("Session logged.")).toBeVisible();

  // Today is Wednesday, so that is the date of the second attempt.
  await rally.expectSaved(
    `${week.tue.name}: Hill repeats, 45 of 50 min, effort 7, Trail running`,
    `${week.tue.name}: Hill repeats, 10 min, unplanned, effort 2, Trail running`,
  );
  await rally.press(rally.session("Hill repeats").first());
  await expect(rally.attempt(45)).toContainText(`${week.wed.name}, on the plan`);
});

test("the plan moves to another log", async ({ rally, week }) => {
  await rally.logged(await rally.planned(week.tue, "Hill repeats", 50), 45, 7);
  await rally.unplanned(week.mon, "Hill repeats", 10, 2);
  await rally.open();

  // Monday's log comes first, and Tuesday's plan after it.
  await rally.press(rally.session("Hill repeats").last());
  await rally.press(rally.attempt(10));
  await expect(rally.text(`10 min on ${week.mon.name} is on the plan.`)).toBeVisible();

  await rally.expectSaved(
    `${week.tue.name}: Hill repeats, 10 of 50 min, effort 2, Trail running`,
    `${week.tue.name}: Hill repeats, 45 min, unplanned, effort 7, Trail running`,
  );
});
