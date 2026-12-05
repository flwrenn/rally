// Prints what the Apple Health bridge has delivered so far, without sample values.
// usage: RALLY_BRIDGE_DIR=<folder> node scripts/bridge-report.ts
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { renderBridgeSummary, summarizeBridge } from "../packages/ingest/src/bridge-report.ts";

const dir = process.env.RALLY_BRIDGE_DIR;
if (!dir) {
  console.error("Set RALLY_BRIDGE_DIR to the folder the bridge endpoint writes to.");
  process.exit(2);
}
const receipts = readdirSync(dir)
  .filter((file) => file.endsWith(".json"))
  .map((file) => JSON.parse(readFileSync(join(dir, file), "utf8")));
console.log(renderBridgeSummary(summarizeBridge(receipts)));
