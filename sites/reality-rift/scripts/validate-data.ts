/** Validates data/content.json against the contract. Runs before every build. */
import { readFileSync } from "node:fs";
import { SiteContent } from "../core/contract/schema";

const file = "data/content.json";
const result = SiteContent.safeParse(JSON.parse(readFileSync(file, "utf8")));
if (!result.success) {
  console.error(`${file} does not match the contract:`);
  for (const issue of result.error.issues) {
    console.error(`  ${issue.path.join(".")}: ${issue.message}`);
  }
  process.exit(1);
}
const c = result.data;
console.log(`${file}: ok (${c.folds.length} folds, ${c.thoughts.length} thoughts, ${c.sections.length} sections)`);
