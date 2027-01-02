import { expect, type Rally, test, type Week } from "./week";

/** Opens the New session form on today and fills in a climb that was never planned. */
async function enterClimb(rally: Rally) {
  await rally.open();
  await rally.press(rally.button("Add session"));
  await rally.press(rally.choice("Sport", "Bouldering"));
  await rally.field("Session type").fill("Extra climb");
  await rally.enterLog(60, 6);
}
const oneClimb = ({ wed }: Week) =>
  `${wed.name}: Extra climb, 60 min, unplanned, effort 6, Bouldering`;

const UNCONFIRMED = "The connection failed. The log could not be confirmed.";

test("a session that was never planned is logged", async ({ rally, week }) => {
  await enterClimb(rally);
  await rally.press(rally.button("Save log"));
  await expect(rally.text("Session logged.")).toBeVisible();

  await rally.expectSaved(oneClimb(week));
});

test("a second run of a planned kind stays off the plan", async ({ rally, week }) => {
  await rally.planned(week.tue, "Easy run", 40);
  await rally.open();

  await rally.press(rally.day(week.mon));
  await rally.press(rally.button("Add session"));
  await rally.press(rally.choice("Sport", "Trail running"));
  await rally.press(rally.button(/^Easy run$/));
  await rally.enterLog(20, 4);
  await rally.press(rally.button("Save log"));
  await expect(rally.text("Session logged.")).toBeVisible();

  await rally.expectSaved(
    `${week.mon.name}: Easy run, 20 min, unplanned, effort 4, Trail running`,
    `${week.tue.name}: Easy run, 40 min, no log this week, Trail running`,
  );
});

test.describe("an unplanned log whose request never arrives", () => {
  test("is saved once by a second Save", async ({ rally, week }) => {
    await enterClimb(rally);
    await rally.loseRequest("POST");
    await rally.press(rally.button("Save log"));
    await expect(rally.text(UNCONFIRMED)).toBeVisible();

    await rally.press(rally.button("Save log"));
    await expect(rally.text("Session logged.")).toBeVisible();
    await rally.expectSaved(oneClimb(week));
  });

  test("comes back with the form when nobody could look for it", async ({ rally, week }) => {
    await enterClimb(rally);
    await rally.loseRequest("POST");
    // The page looks for the log after the save, and again when the form is closed.
    await rally.loseRequest("GET");
    await rally.loseRequest("GET");
    await rally.press(rally.button("Save log"));
    await expect(rally.text(UNCONFIRMED)).toBeVisible();
    await rally.press(rally.button("Close New session"));
    await expect(rally.field("Session type")).toBeHidden();

    await rally.press(rally.button("Add session"));
    await expect(rally.field("Session type")).toHaveValue("Extra climb");
    await rally.press(rally.button("Save log"));
    await expect(rally.text("Session logged.")).toBeVisible();
    await rally.expectSaved(oneClimb(week));
  });

  test("comes back as the planned session that it became, which is added once", async ({
    rally,
    week,
  }) => {
    await enterClimb(rally);
    await rally.loseRequest("POST");
    await rally.loseRequest("GET");
    await rally.press(rally.button("Save log"));
    await expect(rally.text(UNCONFIRMED)).toBeVisible();

    await rally.press(rally.choice("The new session is", "Planned"));
    await rally.press(rally.choice("Tier", "Key"));
    await rally.loseAnswer("POST");
    await rally.press(rally.button("Add session"));
    await expect(rally.text("The change could not be confirmed.")).toBeVisible();
    await rally.loseRequest("GET");
    await rally.press(rally.button("Close New session"));
    await expect(rally.field("Session type")).toBeHidden();

    await rally.press(rally.button("Add session"));
    await expect(rally.field("Session type")).toHaveValue("Extra climb");
    await rally.press(rally.button("Add session"));
    await expect(rally.text("Session saved.")).toBeVisible();
    await rally.expectSaved(
      `${week.wed.name}: Extra climb, 60 min planned, Bouldering, key session`,
    );
  });

  for (const shown of ["Planned", "Logged"]) {
    test(`leaves the words about the planned session tried since, on ${shown}`, async ({
      rally,
    }) => {
      await enterClimb(rally);
      await rally.loseAnswer("POST");
      await rally.loseRequest("GET");
      await rally.press(rally.button("Save log"));
      await expect(rally.text(UNCONFIRMED)).toBeVisible();

      await rally.press(rally.choice("The new session is", "Planned"));
      await rally.press(rally.choice("Tier", "Key"));
      await rally.loseAnswer("POST");
      await rally.press(rally.button("Add session"));
      await expect(rally.text("The change could not be confirmed.")).toBeVisible();

      await rally.press(rally.choice("The new session is", shown));
      // Back in its week, the log is listed.
      await rally.press(rally.button("Next week"));
      await rally.press(rally.button("Previous week"));
      await expect(rally.text("was logged.")).toBeVisible();
      await expect(rally.text("The change could not be confirmed.")).toBeVisible();
    });
  }

  test("comes back with room for another planned session, once one was saved", async ({
    rally,
    week,
  }) => {
    await enterClimb(rally);
    await rally.loseRequest("POST");
    await rally.loseRequest("GET");
    await rally.press(rally.button("Save log"));
    await expect(rally.text(UNCONFIRMED)).toBeVisible();

    await rally.press(rally.choice("The new session is", "Planned"));
    await rally.press(rally.choice("Tier", "Key"));
    // The session is saved, and then nobody can look for the log.
    await rally.loseRequest("GET");
    await rally.press(rally.button("Add session"));
    await expect(rally.text("Session saved.")).toBeVisible();

    await rally.press(rally.button("Add session"));
    await expect(rally.field("Session type")).toHaveValue("Extra climb");
    await rally.press(rally.choice("The new session is", "Planned"));
    await rally.field("Minutes").fill("30");
    await rally.press(rally.choice("Tier", "Optional"));
    await rally.press(rally.button("Add session"));
    await expect(rally.text("Session saved.")).toBeVisible();
    await rally.expectSaved(
      `${week.wed.name}: Extra climb, 60 min planned, Bouldering, key session`,
      `${week.wed.name}: Extra climb, 30 min planned, Bouldering`,
    );
  });

  test("is saved once when it arrives after a second Save", async ({ rally, week }) => {
    await enterClimb(rally);
    const arrive = await rally.holdRequest("POST");
    await rally.press(rally.button("Save log"));
    await expect(rally.text(UNCONFIRMED)).toBeVisible();

    await rally.press(rally.button("Save log"));
    await expect(rally.text("Session logged.")).toBeVisible();
    await arrive();
    await rally.expectSaved(oneClimb(week));
  });
});

test.describe("an unplanned log whose answer is lost", () => {
  test("shows as saved at once", async ({ rally, week }) => {
    await enterClimb(rally);
    await rally.loseAnswer("POST");
    await rally.press(rally.button("Save log"));
    await expect(rally.text("Session logged.")).toBeVisible();

    await rally.expectSaved(oneClimb(week));
  });

  test("is one log after a change and a second Save", async ({ rally, week }) => {
    await enterClimb(rally);
    await rally.loseAnswer("POST");
    await rally.loseRequest("GET");
    await rally.press(rally.button("Save log"));
    await expect(rally.text(UNCONFIRMED)).toBeVisible();

    await rally.field("Minutes").fill("75");
    await rally.press(rally.button("Save log"));
    await expect(rally.text("held other values, and they were not saved.")).toBeVisible();
    await rally.expectSaved(oneClimb(week));
  });

  test("is found when the form is closed", async ({ rally, week }) => {
    await enterClimb(rally);
    await rally.loseAnswer("POST");
    await rally.loseRequest("GET");
    await rally.press(rally.button("Save log"));
    await expect(rally.text(UNCONFIRMED)).toBeVisible();

    await rally.press(rally.button("Close New session"));
    await expect(rally.text(`Extra climb on ${week.wed.name}`)).toContainText("was logged.");
    await rally.expectShown(oneClimb(week));

    // The next form starts empty, so that nobody saves the climb again by mistake.
    await rally.press(rally.button("Add session"));
    await expect(rally.field("Session type")).toHaveValue("");
    await rally.expectSaved(oneClimb(week));
  });
});

test("a double tap on Save log saves one unplanned log", async ({ rally, week }) => {
  await enterClimb(rally);
  await rally.slowDown("POST");
  await rally.pressTwice(rally.button("Save log"));
  await expect(rally.text("Session logged.")).toBeVisible();

  await rally.expectSaved(oneClimb(week));
});
