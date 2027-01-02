// Scores the rule engine: the scenarios, the generated weeks against the
// brute-force checker, every round of planted bugs, and `pnpm check`.
// packages/engine/proof/README.md says what each part proves.
//
// usage: pnpm score [--weeks N] [--round N] [--skip-check] [--remember]
//        --round runs one round of planted bugs alone, and nothing else.
//        --remember writes which test caught each bug, so that the next score
//        tries that one first. A bug counts as caught only when a test fails now.
// exit:  0 every part passed, 1 one did not, 2 bad invocation.
import { execFileSync, spawn, spawnSync } from "node:child_process";
import {
  cpSync,
  existsSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { availableParallelism, tmpdir } from "node:os";
import { basename, join } from "node:path";
import { parseArgs } from "node:util";
import { checkProposal, RULES, type RuleId } from "../packages/engine/src/index.ts";
import { SCENARIOS } from "../packages/engine/src/scenarios/index.ts";
import { bruteForceVerdict } from "../packages/engine/src/testing/brute-force-checker.ts";
import { generateWeek } from "../packages/engine/src/testing/generate-week.ts";
import { verdictText } from "../packages/engine/src/testing/verdict-text.ts";

/** One change to one line of the engine, which `find` names by its exact text. */
type Bug = {
  id: string;
  file: string;
  find: string;
  replace: string;
  change: string;
  /** The same mistake in the code as it stands now, when that code was rewritten since. Its `change`
   * gives a new example, when the first one no longer shows the mistake. */
  ported?: { file?: string; find: string; replace: string; change?: string };
  /** Why the mistake can no longer be made, when the rule it broke has changed. */
  retired?: string;
};
type Round = {
  round: number;
  /** The commit whose tests met these bugs for the first time. */
  testsAt: string;
  /** The bugs that those tests let through. */
  survivedFirst: string[];
  bugs: Bug[];
};
type Fate = { bug: Bug; caughtBy: string[]; problem?: string };

/**
 * The tests that try generated or enumerated input by the thousand. They take
 * most of the time, so the ones that catch the most bugs a second go first.
 */
const MASS_TESTS = [
  ["agreement.test.ts", "every-note.test.ts", "every-surrounding.test.ts", "every-word.test.ts"],
  [
    "agreement-more.test.ts",
    "every-pair.test.ts",
    "every-variant.test.ts",
    "every-world.test.ts",
    "same-verdict.test.ts",
  ],
  ["every-constant.test.ts", "every-date.test.ts", "every-size.test.ts", "every-text.test.ts"],
  ["any-world.test.ts", "every-value.test.ts", "same-sense.test.ts", "same-week.test.ts"],
];

const root = join(import.meta.dirname, "..");
const proof = join(root, "packages/engine/proof");
const { values: options } = parseArgs({
  options: {
    weeks: { type: "string", default: "200000" },
    round: { type: "string" },
    "skip-check": { type: "boolean", default: false },
    remember: { type: "boolean", default: false },
  },
});
const weeks = Number(options.weeks);
if (!Number.isInteger(weeks) || weeks < 1) {
  console.error("usage: pnpm score [--weeks N] [--round N] [--skip-check] [--remember]");
  process.exit(2);
}

const rounds = readdirSync(proof)
  .filter((name) => /^round-\d+\.json$/.test(name))
  .map((name): Round => JSON.parse(readFileSync(join(proof, name), "utf8")))
  .sort((a, b) => a.round - b.round);

const memory = join(proof, "caught-by.json");
/** The test that caught each bug when a score last remembered it. */
const caughtLast: Record<string, string> = existsSync(memory)
  ? JSON.parse(readFileSync(memory, "utf8"))
  : {};

function git(...args: string[]): string {
  const run = spawnSync("git", args, { cwd: root, encoding: "utf8" });
  return run.status === 0 ? run.stdout.trim() : "";
}

function scoreHead(): boolean {
  const head = git("rev-parse", "HEAD");
  const branch = git("branch", "--show-current");
  const pushed = git("ls-remote", "origin", `refs/heads/${branch}`).split("\t")[0];
  const clean = git("status", "--porcelain") === "";
  const isPushed = head !== "" && pushed === head;
  console.log(`head ${head} on ${branch}`);
  console.log(`pushed: ${isPushed ? "yes" : "no"}, working tree clean: ${clean ? "yes" : "no"}`);
  return isPushed && clean;
}

function scoreScenarios(): boolean {
  let proposals = 0;
  const wrong: string[] = [];
  for (const { id, request, cases } of SCENARIOS) {
    for (const { title, proposal, expected } of cases) {
      proposals += 1;
      const said = verdictText(checkProposal(request, proposal));
      if (said !== verdictText(expected)) {
        wrong.push(`${id}, ${title}: expected ${verdictText(expected)}, got ${said}`);
      }
    }
  }
  console.log("\n1. Scenarios");
  console.log(
    `   ${SCENARIOS.length} invented weeks, ${proposals} proposals, ${wrong.length} wrong`,
  );
  for (const line of wrong) console.log(`   ${line}`);
  return SCENARIOS.length >= 30 && wrong.length === 0;
}

function scoreWeeks(): boolean {
  const broke = new Map<string, number>();
  const kinds = new Map<string, number>();
  const count = (tally: Map<string, number>, key: string) =>
    tally.set(key, (tally.get(key) ?? 0) + 1);
  let disagreements = 0;
  for (let seed = 1; seed <= weeks; seed += 1) {
    const { request, proposal } = generateWeek(seed);
    const verdict = checkProposal(request, proposal);
    const engine = verdictText(verdict);
    const checker = verdictText(bruteForceVerdict(request, proposal));
    if (engine !== checker) {
      disagreements += 1;
      if (disagreements <= 5) {
        console.log(`   week ${seed}: engine ${engine}, checker ${checker}`);
      }
    }
    count(kinds, verdict.kind);
    for (const rule of new Set(verdict.breaks.map((found) => found.rule))) {
      count(broke, `${rule} ${verdict.kind}`);
    }
  }
  const tally = (key: string) => String(broke.get(key) ?? 0).padStart(9);
  console.log("\n2. Generated weeks");
  console.log(`   ${weeks} weeks, ${disagreements} disagreements with the brute-force checker`);
  console.log(`   ${[...kinds].map(([kind, number]) => `${number} ${kind}`).join(", ")}`);
  console.log("   weeks that broke each rule");
  console.log("   rule  decided the verdict  accepted with a reason");
  let everyRuleBroken = true;
  for (const rule of Object.keys(RULES) as RuleId[]) {
    const decided = (broke.get(`${rule} rejected`) ?? 0) + (broke.get(`${rule} withheld`) ?? 0);
    const deciding = String(decided).padStart(9);
    const explained = RULES[rule].kind === "preference" ? tally(`${rule} accepted`) : "        -";
    console.log(`   ${rule}    ${deciding}            ${explained}`);
    if (Number(deciding) === 0 || explained.trim() === "0") everyRuleBroken = false;
  }
  return weeks >= 100_000 && disagreements === 0 && everyRuleBroken;
}

/** A copy of what the engine's own checks read, so that a planted bug never touches the repo. */
function copyEngine(from: string): string {
  const copy = mkdtempSync(join(tmpdir(), "rally-planted-"));
  for (const path of [
    "docs/RULES.md",
    "packages/engine/src",
    "packages/engine/package.json",
    "packages/engine/tsconfig.json",
    "scripts/check-rule-table.ts",
    "package.json",
    "tsconfig.base.json",
  ]) {
    cpSync(join(from, path), join(copy, path), { recursive: true });
  }
  symlinkSync(join(root, "node_modules"), join(copy, "node_modules"));
  return copy;
}

function run(
  cwd: string,
  command: string,
  ...args: string[]
): Promise<{ code: number; out: string }> {
  return new Promise((resolve, reject) => {
    // The zone that the package sets for its own tests, where the clocks change.
    const child = spawn(command, args, { cwd, env: { ...process.env, TZ: "Europe/Paris" } });
    let out = "";
    child.stdout.on("data", (data) => (out += data));
    child.stderr.on("data", (data) => (out += data));
    child.on("error", reject);
    child.on("close", (code) => resolve({ code: code ?? 1, out }));
  });
}

/**
 * Runs the engine's checks and names those that fail. The quick ones go first,
 * and the mass tests run only when no quick one fails, up to the first failure.
 */
async function failures(
  copy: string,
  likely?: string,
): Promise<{ caughtBy: string[]; problem?: string }> {
  const engine = join(copy, "packages/engine");
  const types = await run(engine, join(root, "node_modules/.bin/tsc"), "--noEmit");
  if (types.code !== 0) return { caughtBy: [], problem: `does not compile: ${types.out.trim()}` };
  if (likely !== undefined && existsSync(join(engine, "src", likely))) {
    const caughtBy = await failingTests(copy, ["--bail=1", likely]);
    if (caughtBy.length > 0) return { caughtBy };
  }
  const quick = await failingTests(
    copy,
    MASS_TESTS.flat().map((name) => `--exclude=**/${name}`),
  );
  const table = await run(copy, "node", "scripts/check-rule-table.ts");
  if (table.code !== 0) quick.push("check-rule-table.ts");
  if (quick.length > 0) return { caughtBy: quick };
  for (const names of MASS_TESTS) {
    const caughtBy = await failingTests(copy, ["--bail=1", ...names]);
    if (caughtBy.length > 0) return { caughtBy };
  }
  return { caughtBy: [] };
}

async function failingTests(copy: string, options: readonly string[]): Promise<string[]> {
  const report = join(copy, "report.json");
  rmSync(report, { force: true });
  const vitest = join(root, "node_modules/.bin/vitest");
  const engine = join(copy, "packages/engine");
  const patience = "--testTimeout=600000";
  await run(
    engine,
    vitest,
    "run",
    patience,
    "--reporter=json",
    `--outputFile=${report}`,
    ...options,
  );
  type Test = { fullName: string; failureMessages: string[] };
  type Report = {
    success: boolean;
    testResults: { name: string; status: string; assertionResults: Test[] }[];
  };
  const { success, testResults }: Report = JSON.parse(readFileSync(report, "utf8"));
  // A slow machine must not look like a caught bug.
  for (const { fullName, failureMessages } of testResults.flatMap(
    (each) => each.assertionResults,
  )) {
    if (failureMessages.some((message) => /timed out in \d+ms/.test(message))) {
      throw new Error(`"${fullName}" ran out of time, which proves nothing about a bug`);
    }
  }
  const failed = testResults.flatMap(({ name, status }) =>
    status === "failed" ? [name.slice(name.lastIndexOf("/src/") + 5)] : [],
  );
  // A run that fails without a failed test proves nothing about the bug.
  if (!success && failed.length === 0) throw new Error(`Vitest failed without a failed test`);
  return failed;
}

async function plant(copy: string, bug: Bug): Promise<Fate> {
  const { file, find, replace } = { ...bug, ...bug.ported };
  const path = join(copy, file);
  const original = readFileSync(path, "utf8");
  if (original.split(find).length !== 2) {
    return { bug, caughtBy: [], problem: "names text that is not in the file exactly once" };
  }
  writeFileSync(
    path,
    original.replace(find, () => replace),
  );
  try {
    return { bug, ...(await failures(copy, caughtLast[bug.id])) };
  } finally {
    writeFileSync(path, original);
  }
}

/** Written after each bug, so that a score that is stopped halfway keeps what it learned. */
function remember({ bug, caughtBy }: Fate): void {
  // The rule table gate is no test file, and it runs with the quick tests.
  const test = caughtBy.find((name) => name.endsWith(".test.ts"));
  if (test === undefined) return;
  caughtLast[bug.id] = test;
  const ids = rounds.flatMap(({ bugs }) => bugs.map(({ id }) => id));
  const known = ids.flatMap((id) => (caughtLast[id] ? [[id, caughtLast[id]] as const] : []));
  writeFileSync(memory, `${JSON.stringify(Object.fromEntries(known), null, 2)}\n`);
}

async function plantAll(bugs: readonly Bug[]): Promise<Fate[]> {
  // An engine that fails with no bug in it would "catch" everything. Every copy is the same.
  const clean = await failures(frozen);
  if (clean.problem || clean.caughtBy.length > 0) {
    throw new Error(`the unchanged engine fails: ${clean.problem ?? clean.caughtBy.join(", ")}`);
  }
  const queue = [...bugs];
  const fates: Fate[] = [];
  const workers = Array.from({ length: Math.max(2, Math.floor(availableParallelism() / 2)) });
  await Promise.all(
    workers.map(async () => {
      const copy = copyEngine(frozen);
      try {
        for (let bug = queue.shift(); bug; bug = queue.shift()) {
          const fate = await plant(copy, bug);
          fates.push(fate);
          if (options.remember) remember(fate);
        }
      } finally {
        rmSync(copy, { recursive: true, force: true });
      }
    }),
  );
  return fates;
}

async function scoreBugs(chosen: readonly Round[]): Promise<boolean> {
  const fates = await plantAll(
    chosen.flatMap((round) => round.bugs.filter((bug) => bug.retired === undefined)),
  );
  const fateOf = new Map(fates.map((fate) => [fate.bug, fate]));
  const texts = rounds.flatMap(({ bugs }) =>
    bugs.map(({ file, find, replace }) => `${file}\n${find}\n${replace}`),
  );
  const areNew = new Set(texts).size === texts.length;
  console.log("\n3. Planted bugs");
  console.log("   round  bugs  caught when first run  retired  caught now  caught by a mass test");
  let allCaught = areNew;
  for (const { round, bugs, survivedFirst } of chosen) {
    const own = bugs.flatMap((bug) => fateOf.get(bug) ?? []);
    const caught = own.filter((fate) => fate.caughtBy.length > 0);
    const onlyWeeks = caught.filter((fate) =>
      fate.caughtBy.every((name) => MASS_TESTS.flat().includes(basename(name))),
    );
    const cells = [
      round,
      bugs.length,
      bugs.length - survivedFirst.length,
      bugs.length - own.length,
      caught.length,
      onlyWeeks.length,
    ];
    const widths = [5, 6, 23, 9, 12, 23];
    console.log(
      `   ${cells.map((cell, index) => String(cell).padStart(widths[index] ?? 0)).join("")}`,
    );
    for (const { bug, caughtBy, problem } of own) {
      if (caughtBy.length === 0)
        console.log(
          `   not caught: ${bug.id}, ${bug.ported?.change ?? bug.change} ${problem ?? ""}`,
        );
    }
    allCaught &&= caught.length === own.length && bugs.length >= 20;
  }
  if (!areNew) console.log("   two rounds plant the same bug");
  return allCaught;
}

function lastTwoCaught(): boolean {
  const lastTwo = rounds.slice(-2).every(({ survivedFirst }) => survivedFirst.length === 0);
  return rounds.length >= 5 && lastTwo;
}

function scoreCheck(): boolean {
  console.log("\n4. pnpm check");
  let code = 0;
  try {
    execFileSync("pnpm", ["check"], {
      cwd: root,
      encoding: "utf8",
      stdio: "pipe",
      maxBuffer: 2 ** 28,
    });
  } catch (error) {
    const failed = error as { status?: number; stdout?: string; stderr?: string };
    code = failed.status ?? 1;
    console.log(`${failed.stdout ?? ""}${failed.stderr ?? ""}`.split("\n").slice(-40).join("\n"));
  }
  console.log(`   exit code ${code}`);
  return code === 0;
}

// Taken once, before anything runs, so that an edit made in the meantime cannot change the score.
const frozen = copyEngine(root);
process.on("exit", () => rmSync(frozen, { recursive: true, force: true }));

if (options.round !== undefined) {
  const chosen = rounds.filter(({ round }) => String(round) === options.round);
  if (chosen.length === 0) {
    console.error(`there is no round ${options.round}`);
    process.exit(2);
  }
  process.exit((await scoreBugs(chosen)) ? 0 : 1);
} else {
  const head = git("rev-parse", "HEAD");
  const parts: [string, boolean][] = [
    ["the pushed head, with a clean tree", scoreHead()],
    ["1. every scenario gets its expected verdict and rule IDs", scoreScenarios()],
    ["2. the engine and the checker agree on every generated week", scoreWeeks()],
    ["3. every planted bug is caught", await scoreBugs(rounds)],
    ["   the last two of at least five rounds were caught on their first run", lastTwoCaught()],
  ];
  if (!options["skip-check"]) parts.push(["4. pnpm check exits 0", scoreCheck()]);
  const stayed = git("rev-parse", "HEAD") === head && git("status", "--porcelain") === "";
  parts.push(["the head and the tree are still the same", stayed]);
  console.log("\nScore");
  for (const [part, passed] of parts) console.log(`   ${passed ? "pass" : "FAIL"}  ${part}`);
  process.exit(parts.every(([, passed]) => passed) && !options["skip-check"] ? 0 : 1);
}
