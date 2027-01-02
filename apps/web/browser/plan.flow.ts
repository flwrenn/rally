import { expect, test } from "./week";

test("a day opens and closes", async ({ rally, week }) => {
  await rally.planned(week.tue, "Easy run", 40);
  await rally.open();

  await rally.press(rally.day(week.tue));
  await expect(rally.ground(week.tue).getByRole("heading")).toHaveText("Easy run");

  await rally.press(rally.button(`Close ${week.tue.name}`));
  await expect(rally.ground(week.tue)).toBeHidden();
  await expect(rally.text("0 of 1 planned sessions have a log this week")).toBeVisible();
});

test("a planned session is added", async ({ rally, week }) => {
  await rally.open();

  await rally.press(rally.day(week.thu));
  await rally.press(rally.button("Add session"));
  await rally.press(rally.choice("Sport", "Gym"));
  await rally.field("Session type").fill("Strength");
  await rally.field("Minutes").fill("45");
  await rally.press(rally.choice("Tier", "Key"));
  await rally.press(rally.button("Add session"));
  await expect(rally.text("Session saved.")).toBeVisible();

  await rally.expectSaved(`${week.thu.name}: Strength, 45 min planned, Gym, key session`);
  await rally.press(rally.session("Strength"));
  await expect(rally.tier).toHaveValue("key");
});

test("the tier of a planned session changes", async ({ rally, week }) => {
  await rally.planned(week.thu, "Easy run", 40);
  await rally.open();

  await rally.press(rally.session("Easy run"));
  await rally.tier.selectOption("Optional");
  await expect(rally.text("Tier saved.")).toBeVisible();
  await expect(rally.tier).toHaveValue("optional");

  await rally.expectSaved(`${week.thu.name}: Easy run, 40 min planned, Trail running`);
  await rally.press(rally.session("Easy run"));
  await expect(rally.tier).toHaveValue("optional");
});
