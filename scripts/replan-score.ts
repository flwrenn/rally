// Scores the rule engine: the scenarios, the generated weeks against the
// brute-force checker, every round of planted bugs, and `pnpm check`.
// packages/engine/proof/README.md says what each part proves.
//
// usage: pnpm score [--weeks N] [--round N] [--skip-check]
//        --round runs one round of planted bugs alone, and nothing else.
// exit:  0 every part passed, 1 one did not, 2 bad invocation.
import { execFileSync, spawn, spawnSync } from "node:child_process";
import {
  cpSync,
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
  /** The same mistake in the code as it stands now, when that code was rewritten since. */
  ported?: { file?: string; find: string; replace: string };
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

/** The tests that only compare the engine with the checker. */
const WEEK_TESTS = [
  "agreement.test.ts",
  "agreement-more.test.ts",
  "every-note.test.ts",
  "every-pair.test.ts",
];

const root = join(import.meta.dirname, "..");
const proof = join(root, "packages/engine/proof");
const { values: options } = parseArgs({
  options: {
    weeks: { type: "string", default: "200000" },
    round: { type: "string" },
    "skip-check": { type: "boolean", default: false },
  },
});
const weeks = Number(options.weeks);
if (!Number.isInteger(weeks) || weeks < 1) {
  console.error("usage: pnpm score [--weeks N] [--round N] [--skip-check]");
  process.exit(2);
}

const rounds = readdirSync(proof)
  .filter((name) => /^round-\d+\.json$/.test(name))
  .map((name): Round => JSON.parse(readFileSync(join(proof, name), "utf8")))
  .sort((a, b) => a.round - b.round);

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
function copyEngine(): string {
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
    cpSync(join(root, path), join(copy, path), { recursive: true });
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

/** Runs the engine's tests and the rule table gate, and names the ones that fail. */
async function failures(copy: string): Promise<{ caughtBy: string[]; problem?: string }> {
  const engine = join(copy, "packages/engine");
  const types = await run(engine, join(root, "node_modules/.bin/tsc"), "--noEmit");
  if (types.code !== 0) return { caughtBy: [], problem: `does not compile: ${types.out.trim()}` };
  const report = join(copy, "report.json");
  await run(
    engine,
    join(root, "node_modules/.bin/vitest"),
    "run",
    "--reporter=json",
    `--outputFile=${report}`,
  );
  type Report = { testResults: { name: string; status: string }[] };
  const { testResults }: Report = JSON.parse(readFileSync(report, "utf8"));
  const caughtBy = testResults.flatMap(({ name, status }) =>
    status === "failed" ? [basename(name)] : [],
  );
  const table = await run(copy, "node", "scripts/check-rule-table.ts");
  if (table.code !== 0) caughtBy.push("check-rule-table.ts");
  return { caughtBy };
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
    return { bug, ...(await failures(copy)) };
  } finally {
    writeFileSync(path, original);
  }
}

async function plantAll(bugs: readonly Bug[]): Promise<Fate[]> {
  const queue = [...bugs];
  const fates: Fate[] = [];
  const workers = Array.from({ length: Math.max(2, Math.floor(availableParallelism() / 2)) });
  await Promise.all(
    workers.map(async () => {
      const copy = copyEngine();
      try {
        // A copy that fails with no bug in it would "catch" everything.
        const clean = await failures(copy);
        if (clean.problem || clean.caughtBy.length > 0) {
          throw new Error(
            `the unchanged engine fails: ${clean.problem ?? clean.caughtBy.join(", ")}`,
          );
        }
        for (let bug = queue.shift(); bug; bug = queue.shift()) fates.push(await plant(copy, bug));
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
  console.log(
    "   round  bugs  caught when first run  retired  caught now  now only by generated weeks",
  );
  let allCaught = areNew;
  for (const { round, bugs, survivedFirst } of chosen) {
    const own = bugs.flatMap((bug) => fateOf.get(bug) ?? []);
    const caught = own.filter((fate) => fate.caughtBy.length > 0);
    const onlyWeeks = caught.filter((fate) =>
      fate.caughtBy.every((name) => WEEK_TESTS.includes(name)),
    );
    const cells = [
      round,
      bugs.length,
      bugs.length - survivedFirst.length,
      bugs.length - own.length,
      caught.length,
      onlyWeeks.length,
    ];
    const widths = [5, 6, 23, 9, 12, 29];
    console.log(
      `   ${cells.map((cell, index) => String(cell).padStart(widths[index] ?? 0)).join("")}`,
    );
    for (const { bug, caughtBy, problem } of own) {
      if (caughtBy.length === 0)
        console.log(`   not caught: ${bug.id}, ${bug.change} ${problem ?? ""}`);
    }
    allCaught &&= caught.length === own.length && bugs.length >= 20;
  }
  if (!areNew) console.log("   two rounds plant the same bug");
  const lastTwo = rounds.slice(-2).every((round) => round.survivedFirst.length === 0);
  return allCaught && rounds.length >= 5 && lastTwo;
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

if (options.round !== undefined) {
  const chosen = rounds.filter(({ round }) => String(round) === options.round);
  await scoreBugs(chosen);
} else {
  const parts: [string, boolean][] = [
    ["the pushed head, with a clean tree", scoreHead()],
    ["1. every scenario gets its expected verdict and rule IDs", scoreScenarios()],
    ["2. the engine and the checker agree on every generated week", scoreWeeks()],
    ["3. the last two of at least five rounds were fully caught", await scoreBugs(rounds)],
  ];
  if (!options["skip-check"]) parts.push(["4. pnpm check exits 0", scoreCheck()]);
  console.log("\nScore");
  for (const [part, passed] of parts) console.log(`   ${passed ? "pass" : "FAIL"}  ${part}`);
  process.exit(parts.every(([, passed]) => passed) && !options["skip-check"] ? 0 : 1);
}
