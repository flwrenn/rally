// Writes the "rally bridge" shortcut for the Shortcuts app.
// usage: node scripts/bridge-shortcut.ts <out.shortcut> [--history]
//   --history  the shortcut to run once, which reads ten years of nutrition
// The file is unsigned. Sign it before sending it to the phone:
//   shortcuts sign --mode anyone --input <out.shortcut> --output <signed.shortcut>
import { writeFileSync } from "node:fs";
import {
  bridgeShortcutFile,
  bridgeTypes,
  historyTypes,
} from "../packages/ingest/src/apple-health-shortcut.ts";

const [out, option, ...rest] = process.argv.slice(2);
if (
  !out ||
  out.startsWith("--") ||
  rest.length > 0 ||
  (option !== undefined && option !== "--history")
) {
  console.error("usage: node scripts/bridge-shortcut.ts <out.shortcut> [--history]");
  process.exit(2);
}
const types = option === "--history" ? historyTypes : bridgeTypes;
writeFileSync(out, bridgeShortcutFile({ types }));
console.log(`Wrote ${out}: ${types.length} Health types, no URL and no token inside.`);
