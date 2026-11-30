/** Validates data/content.json against the contract. Runs before every build. */
import { readFileSync } from "node:fs";
import { existsSync } from "node:fs";
import { SiteContent } from "../core/contract/schema";
import { SiteContent as SiteContentV2 } from "../core/contract/schema-v2";
import { PhotoList, hasGpsMetadata } from "../core/contract/photos";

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

function failContract(name: string, issues: { path: PropertyKey[]; message: string }[]): never {
  console.error(`${name} does not match the contract:`);
  for (const issue of issues) {
    console.error(`  ${issue.path.map(String).join(".")}: ${issue.message}`);
  }
  process.exit(1);
}

const fileV2 = "data/content-v2.json";
const resultV2 = SiteContentV2.safeParse(JSON.parse(readFileSync(fileV2, "utf8")));
if (!resultV2.success) failContract(fileV2, resultV2.error.issues);
const v2 = resultV2.data;
console.log(`${fileV2}: ok (${v2.pages.length} pages, ${v2.groups.length} groups, ${v2.thoughts.length} thoughts)`);

const filePhotos = "data/photos.json";
const resultPhotos = PhotoList.safeParse(JSON.parse(readFileSync(filePhotos, "utf8")));
if (!resultPhotos.success) failContract(filePhotos, resultPhotos.error.issues);
const photoList = resultPhotos.data;
let photoFailures = 0;
for (const photo of photoList.photos) {
  const path = `public/photos/${photo.file}`;
  if (!existsSync(path)) {
    console.error(`${filePhotos}: ${photo.file} is listed but ${path} does not exist`);
    photoFailures++;
    continue;
  }
  if (hasGpsMetadata(readFileSync(path))) {
    console.error(`${photo.file} contains GPS location metadata; strip it before adding the photo`);
    photoFailures++;
  }
}
if (photoFailures > 0) process.exit(1);
console.log(`${filePhotos}: ok (${photoList.photos.length} photos)`);
