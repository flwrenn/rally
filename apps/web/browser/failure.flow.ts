import { expect, type Rally, test, type Week } from "./week";

// Each of these lost or doubled a session before. The refresh at the end shows the record as it is.

const UNCONFIRMED = "The connection failed. The log could not be confirmed.";

/** Opens Tuesday's plan of 40 minutes and fills in its first log. */
async function enterFirstLog(rally: Rally, week: Week) {
  await rally.planned(week.tue, "Easy run", 40);
  await rally.open();
  await rally.press(rally.session("Easy run"));
  await rally.enterLog(35, 3);
}
const oneLog = ({ tue }: Week) => [`${tue.name}: Easy run, 35 of 40 min, effort 3, Trail running`];

/** Opens Tuesday's plan of 50 minutes, which has a log, and fills in another attempt. */
async function enterAttempt(rally: Rally, week: Week) {
  await rally.logged(await rally.planned(week.tue, "Hill repeats", 50), 10, 2);
  await rally.open();
  await rally.press(rally.session("Hill repeats"));
  await rally.press(rally.button("Log another attempt"));
  await rally.enterLog(45, 7);
}
const bothLogs = ({ tue }: Week) => [
  `${tue.name}: Hill repeats, 45 of 50 min, effort 7, Trail running`,
  `${tue.name}: Hill repeats, 10 min, unplanned, effort 2, Trail running`,
];

/** Opens a plan that has a log and could take another one. */
async function openTwoLogs(rally: Rally, week: Week) {
  await rally.logged(await rally.planned(week.tue, "Hill repeats", 50), 10, 2);
  await rally.unplanned(week.tue, "Hill repeats", 45, 7);
  await rally.open();
  await rally.press(rally.session("Hill repeats").first());
}

/** Opens Thursday and fills in a planned session of 45 minutes. */
async function enterPlan(rally: Rally, week: Week) {
  await rally.press(rally.day(week.thu));
  await rally.press(rally.button("Add session"));
  await rally.press(rally.choice("Sport", "Gym"));
  await rally.field("Session type").fill("Strength");
  await rally.field("Minutes").fill("45");
  await rally.press(rally.choice("Tier", "Key"));
}
const onePlan = ({ thu }: Week) => `${thu.name}: Strength, 45 min planned, Gym, key session`;

test.describe("a log whose request never arrives", () => {
  test("is saved once by a second Save", async ({ rally, week }) => {
    await enterFirstLog(rally, week);
    await rally.loseRequest("POST");
    await rally.press(rally.button("Save log"));
    await expect(rally.text(UNCONFIRMED)).toBeVisible();

    await rally.press(rally.button("Save log"));
    await expect(rally.text("Session logged.")).toBeVisible();
    await rally.expectSaved(...oneLog(week));
  });

  test("is saved once by a second Save, for another attempt", async ({ rally, week }) => {
    await enterAttempt(rally, week);
    await rally.loseRequest("POST");
    await rally.press(rally.button("Save log"));
    await expect(rally.text(UNCONFIRMED)).toBeVisible();

    await rally.press(rally.button("Save log"));
    await expect(rally.text("Session logged.")).toBeVisible();
    await rally.expectSaved(...bothLogs(week));
  });

  test("is saved once when it arrives after a second Save", async ({ rally, week }) => {
    await enterAttempt(rally, week);
    const arrive = await rally.holdRequest("POST");
    await rally.press(rally.button("Save log"));
    await expect(rally.text(UNCONFIRMED)).toBeVisible();

    await rally.press(rally.button("Save log"));
    await expect(rally.text("Session logged.")).toBeVisible();
    await arrive();
    await rally.expectSaved(...bothLogs(week));
  });
});

test.describe("a log whose answer is lost", () => {
  test("is not saved again by a second Save", async ({ rally, week }) => {
    await enterFirstLog(rally, week);
    await rally.loseAnswer("POST");
    await rally.press(rally.button("Save log"));
    await expect(rally.text(UNCONFIRMED)).toBeVisible();

    // The first Save did arrive, so its 35 minutes stay.
    await rally.field("Minutes").fill("36");
    await rally.press(rally.button("Save log"));
    await expect(rally.text("held other values, and they were not saved.")).toBeVisible();
    await rally.expectSaved(...oneLog(week));
  });

  test("shows as saved at once, for another attempt", async ({ rally, week }) => {
    await enterAttempt(rally, week);
    await rally.loseAnswer("POST");
    await rally.press(rally.button("Save log"));
    await expect(rally.text("Session logged.")).toBeVisible();

    await rally.expectSaved(...bothLogs(week));
  });

  test("shows as saved after Retry, when the week could not be read", async ({ rally, week }) => {
    await enterAttempt(rally, week);
    await rally.loseAnswer("POST");
    await rally.loseRequest("GET");
    await rally.press(rally.button("Save log"));
    await expect(rally.text("The week could not be loaded.")).toBeVisible();

    await rally.press(rally.button("Retry"));
    await expect(rally.attempt(45)).toContainText("on the plan");
    await expect(rally.button("Save log")).toBeHidden();
    await rally.expectSaved(...bothLogs(week));
  });
});

test.describe("a planned session whose answer is lost", () => {
  const PLAN_UNCONFIRMED = "The connection failed. The change could not be confirmed.";

  test("is not added again by a second Add session", async ({ rally, week }) => {
    await rally.open();
    await enterPlan(rally, week);
    await rally.loseAnswer("POST");
    await rally.press(rally.button("Add session"));
    await expect(rally.text(PLAN_UNCONFIRMED)).toBeVisible();

    await rally.press(rally.button("Add session"));
    await expect(rally.text("Session saved.")).toBeVisible();
    await rally.expectSaved(onePlan(week));
  });

  test("stays as it was saved when its form changed since", async ({ rally, week }) => {
    await rally.open();
    await enterPlan(rally, week);
    await rally.loseAnswer("POST");
    await rally.press(rally.button("Add session"));
    await expect(rally.text(PLAN_UNCONFIRMED)).toBeVisible();

    await rally.field("Minutes").fill("60");
    await rally.press(rally.button("Add session"));
    const words = "was planned. The form held other values, and they were not saved.";
    await expect(rally.text(words)).toBeVisible();
    await rally.expectSaved(onePlan(week));
  });

  test("is not said to be saved while an answer cannot be read", async ({ rally, week }) => {
    await rally.open();
    await enterPlan(rally, week);
    await rally.loseAnswer("POST");
    await rally.press(rally.button("Add session"));
    await expect(rally.text(PLAN_UNCONFIRMED)).toBeVisible();

    await rally.field("Minutes").fill("60");
    await rally.cutAnswer("POST");
    await rally.press(rally.button("Add session"));
    await expect(rally.text("The change could not be confirmed.")).toBeVisible();
    await expect(rally.field("Minutes")).toHaveValue("60");

    await rally.press(rally.button("Add session"));
    await expect(rally.text("The form held other values")).toBeVisible();
    await rally.expectSaved(onePlan(week));
  });

  test("can have another one like it beside it, entered on purpose", async ({ rally, week }) => {
    await rally.open();
    for (const _ of ["morning", "evening"]) {
      await enterPlan(rally, week);
      await rally.press(rally.button("Add session"));
      await expect(rally.text("Session saved.")).toBeVisible();
      await rally.press(rally.button(`Close ${week.thu.name}`));
    }
    await rally.expectSaved(onePlan(week), onePlan(week));
  });
});

test.describe("a move of the plan", () => {
  test("changes nothing when its request never arrives", async ({ rally, week }) => {
    await openTwoLogs(rally, week);
    await rally.loseRequest("PATCH");
    await rally.press(rally.attempt(45));
    await expect(
      rally.text("The connection failed. The move could not be confirmed."),
    ).toBeVisible();
    await expect(rally.attempt(10)).toContainText("on the plan");

    await rally.expectSaved(
      `${week.tue.name}: Hill repeats, 10 of 50 min, effort 2, Trail running`,
      `${week.tue.name}: Hill repeats, 45 min, unplanned, effort 7, Trail running`,
    );
  });

  test("shows as done when its answer is lost", async ({ rally, week }) => {
    await openTwoLogs(rally, week);
    await rally.loseAnswer("PATCH");
    await rally.press(rally.attempt(45));
    await expect(rally.text(`45 min on ${week.tue.name} is on the plan.`)).toBeVisible();

    await rally.expectSaved(...bothLogs(week));
  });
});

test.describe("a double tap", () => {
  test("on Save log saves one attempt while the answer is slow", async ({ rally, week }) => {
    await enterAttempt(rally, week);
    await rally.slowDown("POST");
    await rally.pressTwice(rally.button("Save log"));
    await expect(rally.text("Session logged.")).toBeVisible();

    await rally.expectSaved(...bothLogs(week));
  });

  test("on another log moves the plan once", async ({ rally, week }) => {
    await openTwoLogs(rally, week);
    await rally.pressTwice(rally.attempt(45));
    await expect(rally.text(`45 min on ${week.tue.name} is on the plan.`)).toBeVisible();

    await rally.expectSaved(...bothLogs(week));
  });

  test("on Add session adds one planned session", async ({ rally, week }) => {
    await rally.open();
    await enterPlan(rally, week);
    await rally.slowDown("POST");
    await rally.pressTwice(rally.button("Add session"));
    await expect(rally.text("Session saved.")).toBeVisible();

    await rally.expectSaved(onePlan(week));
  });
});
