import { cp, mkdir, readFile, writeFile } from "node:fs/promises";
import assert from "node:assert/strict";
import { initialDemo, compareDemo, changeDemo } from "../src/domain/rent-demo.ts";
import { money } from "../src/lib/presentation.ts";

const source = new URL("../../landing/", import.meta.url);
const output = new URL("../site-dist/", import.meta.url);
const demo = initialDemo();
const template = await readFile(new URL("index.html", source), "utf8");
const options = [0, 30, 50, 100].map(percent => {
  const search = changeDemo(demo, {kind:"fee",index:0}, String(percent), "percent");
  const {row,entry,difference} = compareDemo(search,12).cards[0]!;
  const balance = (difference < 0 ? "Не хватает " : "Останется ") + money(Math.abs(difference));
  assert(row.commission !== null);
  return `<button type="button" aria-pressed="${percent === 50}" data-fee="${money(row.commission)}" data-due="${money(entry)}" data-balance="${balance}" data-fits="${difference >= 0}">${percent}%</button>`;
});
assert(template.includes("<!-- options -->"));
await mkdir(new URL("demo/", output), {recursive:true});
await mkdir(new URL("guide/", output), {recursive:true});
for (const asset of ["onest.woff2", "Onest-OFL.txt", "style.css", "landing.js", "house.svg"]) {
  await cp(new URL("assets/" + asset, source), new URL("guide/" + asset, output));
}
await cp(new URL("../public/examples/1643383.jpg", import.meta.url),new URL("guide/1643383.jpg",output));
await cp(new URL("../demo-dist/index.html", import.meta.url), new URL("demo/index.html", output));
await writeFile(new URL("index.html", output), template.replace("<!-- options -->", options.join("\n")));
console.log("Built landing and standalone demo in site-dist");
