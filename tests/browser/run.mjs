// Runs every browser check against the production build: npm run build && npm run test:browser
import { spawnSync } from "node:child_process";
import { readdirSync } from "node:fs";
const dir = new URL(".", import.meta.url).pathname;
const skip = new Set(["run.mjs", "helpers.mjs"]);
const bad = [];
for (const file of readdirSync(dir).filter((f) => f.endsWith(".mjs") && !skip.has(f)).sort()) {
  console.log(`\n=== ${file}`);
  if (spawnSync(process.execPath, [dir + file], { stdio: "inherit" }).status !== 0) bad.push(file);
}
console.log(bad.length ? `\nFAILED: ${bad.join(", ")}` : "\nall browser checks passed");
process.exitCode = bad.length ? 1 : 0;
