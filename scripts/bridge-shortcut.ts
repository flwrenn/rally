// Writes the "rally bridge" shortcut for the Shortcuts app.
// usage: node scripts/bridge-shortcut.ts <out.shortcut>
// The file is unsigned. Sign it before sending it to the phone:
//   shortcuts sign --mode anyone --input <out.shortcut> --output <signed.shortcut>
import { writeFileSync } from "node:fs";
import { bridgeShortcutFile, bridgeTypes } from "../packages/ingest/src/apple-health-shortcut.ts";

const out = process.argv[2];
if (!out) {
  console.error("usage: node scripts/bridge-shortcut.ts <out.shortcut>");
  process.exit(2);
}
writeFileSync(out, bridgeShortcutFile({ types: bridgeTypes }));
console.log(`Wrote ${out}: ${bridgeTypes.length} Health types, no URL and no token inside.`);
