import {
  test as base,
  expect,
  type Locator,
  type Page,
  type Request,
  type Route,
} from "@playwright/test";

/** A day of the test's own week, with the names that the app gives it. */
export type Day = { date: string; name: string; inFull: string };

const NAMES = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] as const;
export type Week = Record<Lowercase<(typeof NAMES)[number]>, Day>;

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

/** The demo fills the week of the real today. The tests stay a long way from it. */
const FIRST_MONDAY = Date.UTC(2100, 0, 4);

function weekFrom(monday: number): Week {
  const inFull = new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "long",
    timeZone: "UTC",
  });
  const days = NAMES.map((name, index) => {
    const day = new Date(monday + (index * WEEK_MS) / 7);
    const names = { name: `${name} ${day.getUTCDate()}`, inFull: inFull.format(day) };
    return [name.toLowerCase(), { date: day.toISOString().slice(0, 10), ...names }];
  });
  return Object.fromEntries(days);
}

/** The app ignores a tap on a control that appeared less than 400 ms ago. A person is slower. */
const REACH_MS = 450;

/** Between the two taps of a double tap. */
const DOUBLE_TAP_MS = 120;

/** Longer than a double tap, so that its second tap comes while the save is on its way. */
const SLOW_MS = 600;

type Method = "GET" | "POST" | "PATCH";

type Plan = { id: string; date: string; sport: string; sessionType: string };

/** What a person does on the week screen, and what they see there. */
export class Rally {
  readonly #page: Page;
  readonly #days: readonly Day[];
  readonly #touch: boolean;

  constructor(page: Page, week: Week, touch: boolean) {
    this.#page = page;
    this.#days = Object.values(week);
    this.#touch = touch;
  }

  async #post(path: string, data: object) {
    const response = await this.#page.request.post(path, { data });
    expect(response.status(), await response.text()).toBe(201);
    return response.json();
  }

  /** Puts a planned trail run in the record, before the app is open. */
  planned(day: Day, sessionType: string, minutes: number): Promise<Plan> {
    const session = { date: day.date, sport: "trail-running", sessionType, minutes };
    return this.#post("/api/sessions", { ...session, tier: "supporting" });
  }

  /** Puts a log on a plan, on the planned day. */
  async logged({ id, date, sport, sessionType }: Plan, minutes: number, effort: number) {
    const session = { date, sport, sessionType, minutes, effort };
    await this.#post("/api/sessions/logged", { ...session, plannedSessionId: id });
  }

  /** Puts a log of a trail run in the record, on no plan. */
  async unplanned(day: Day, sessionType: string, minutes: number, effort: number) {
    const session = { date: day.date, sport: "trail-running", sessionType, minutes, effort };
    await this.#post("/api/sessions/logged", session);
  }

  /** Opens the app. It is noon on Wednesday. */
  async open() {
    const today = this.#days[2]?.date;
    await this.#page.clock.setFixedTime(new Date(`${today}T12:00:00`));
    await this.#page.goto("/");
    await expect(this.week).toBeVisible();
  }

  /** The week, where a button stands for each day and for each session. */
  get week() {
    return this.#page.getByRole("region", { name: "Days" });
  }

  session(sessionType: string) {
    return this.week.getByRole("button", { name: `${sessionType}, ` });
  }

  day(day: Day) {
    return this.week.getByRole("button", { name: day.inFull });
  }

  /** The band below the week, while a day is open in it. */
  ground(day: Day) {
    return this.#page.getByRole("region", { name: day.name });
  }

  button(name: string | RegExp) {
    return this.#page.getByRole("button", { name });
  }

  field(label: string) {
    return this.#page.getByLabel(label, { exact: true });
  }

  /** One of a set of choices, such as a sport or an effort. */
  choice(set: string, name: string) {
    const group = this.#page.getByRole("group", { name: set });
    return group.getByRole("radio", { name, exact: true });
  }

  /** The choice of a log for the open plan, once it has more than one. */
  attempt(minutes: number) {
    const logs = this.#page.getByRole("group", { name: "Log on the plan" });
    return logs.getByRole("button", { name: `${minutes} min, ` });
  }

  /** The tier of the open session. */
  get tier() {
    return this.#page.getByRole("combobox", { name: /^Tier for / });
  }

  text(words: string) {
    return this.#page.getByText(words);
  }

  /** Clicks, or taps on a phone, after the time it takes to get there. */
  async press(target: Locator) {
    await target.scrollIntoViewIfNeeded();
    await this.#page.waitForTimeout(REACH_MS);
    await (this.#touch ? target.tap() : target.click());
  }

  /** Presses one place twice. By the second press, something else can have moved there. */
  async pressTwice(target: Locator) {
    await target.scrollIntoViewIfNeeded();
    const box = await target.boundingBox();
    if (box === null) throw new Error("There is nothing to press.");
    const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
    const pointer = this.#touch ? this.#page.touchscreen : this.#page.mouse;
    const press = () => ("tap" in pointer ? pointer.tap(x, y) : pointer.click(x, y));
    await this.#page.waitForTimeout(REACH_MS);
    await press();
    await this.#page.waitForTimeout(DOUBLE_TAP_MS);
    await press();
  }

  /** Fills in the card of the open session. */
  async enterLog(minutes: number, effort: number) {
    await this.field("Minutes").fill(`${minutes}`);
    await this.press(this.choice("Effort, 0 to 10", `${effort}`));
  }

  /** Takes the next request of this kind out of the app's hands. A read is a GET of the week. */
  async #intercept(method: Method, handle: (route: Route) => Promise<void>) {
    let done = false;
    await this.#page.route(/\/api\/sessions/, (route) => {
      if (done || route.request().method() !== method) return route.fallback();
      done = true;
      return handle(route);
    });
  }

  /** The next request of this kind never reaches the server. */
  loseRequest(method: Method) {
    return this.#intercept(method, (route) => route.abort());
  }

  /** The server does what the next request asks, but its answer never reaches the app. */
  loseAnswer(method: Method) {
    return this.#intercept(method, async (route) => {
      await route.fetch();
      await route.abort();
    });
  }

  /** The server does what the next request asks, but the app can't read its answer. */
  cutAnswer(method: Method) {
    return this.#intercept(method, async (route) => {
      const response = await route.fetch();
      await route.fulfill({ response, body: "{" });
    });
  }

  /** The app gives up on the next request, which reaches the server only once this is called. */
  async holdRequest(method: Method): Promise<() => Promise<void>> {
    let held: Request | undefined;
    await this.#intercept(method, (route) => {
      held = route.request();
      return route.abort();
    });
    return async () => {
      if (held === undefined) throw new Error("No request was held.");
      await this.#page.request.fetch(held);
    };
  }

  /** The next request of this kind takes a while. */
  slowDown(method: Method) {
    return this.#intercept(method, async (route) => {
      await this.#page.waitForTimeout(SLOW_MS);
      await route.continue();
    });
  }

  /**
   * Expects the week to show these sessions and no others, as in
   * "Tue 5: Easy run, 40 min planned, Trail running". A log that is lost or doubled shows here.
   */
  async expectShown(...sessions: string[]) {
    await expect(this.week).toBeVisible();
    await expect.poll(() => this.#sessions()).toEqual(sessions);
  }

  /** Expects these sessions and no others on the screen, and again after a refresh. */
  async expectSaved(...sessions: string[]) {
    await this.expectShown(...sessions);
    await this.#page.reload();
    await this.expectShown(...sessions);
  }

  async #sessions() {
    const names = await this.week
      .getByRole("button")
      .evaluateAll((all) => all.map((one) => one.ariaLabel ?? one.textContent ?? ""));
    // The button of a day comes before those of its sessions.
    let day: Day | undefined;
    return names.flatMap((name) => {
      const next = this.#days.find(({ inFull }) => name.endsWith(` ${inFull}`));
      day = next ?? day;
      return next ? [] : [`${day?.name}: ${name}`];
    });
  }
}

let weeks = 0;

export const test = base.extend<{ week: Week; rally: Rally }>({
  // biome-ignore lint/correctness/noEmptyPattern: Playwright reads the pattern to see what is needed
  baseURL: ({}, use) => use(`http://127.0.0.1:${process.env.RALLY_PORT}`),
  // biome-ignore lint/correctness/noEmptyPattern: as above
  week: ({}, use, { workerIndex }) => {
    // Two weeks for each test, so that the one after its own is empty too. No worker runs 1000 tests.
    weeks += 1;
    return use(weekFrom(FIRST_MONDAY + (workerIndex * 1000 + weeks) * 2 * WEEK_MS));
  },
  rally: async ({ page, week, hasTouch }, use) => {
    await use(new Rally(page, week, hasTouch));
  },
});

export { expect };
