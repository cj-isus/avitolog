import { build } from "vite";
import { cp, mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";

const source = new URL("../../landing/", import.meta.url);
const output = new URL("../site-dist/", import.meta.url);

// Use the same React entry point, storage and pricing for both versions.
// The static cover, navigation and guide stay visible before JS loads.
await build({
  configFile: fileURLToPath(new URL("../vite.demo.config.ts", import.meta.url)),
  root: fileURLToPath(source),
  mode: "landing",
  build: {
    outDir: fileURLToPath(output),
    assetsInlineLimit: 0,
    assetsDir: "guide",
  },
});

const read = (file: string) => readFile(new URL(file, output), "utf8");
const app = await readFile(new URL("../demo-dist/index.html", import.meta.url), "utf8");
const credits = app.match(/<template id="third-party-notices">([\s\S]*?)<\/template>/);
assert(credits, "Missing notices");
await mkdir(new URL("demo/", output), { recursive: true });
await writeFile(new URL("demo/index.html", output), app);
await writeFile(new URL("guide/notices.html", output),
  '<!doctype html><html lang="ru"><meta charset="utf-8"><meta name="viewport" content="width=device-width">' +
  '<title>Авитолог · Лицензии</title><pre style="white-space:pre-wrap;overflow-wrap:anywhere">' + credits[1] + '</pre></html>');
await cp(new URL("assets/Onest-OFL.txt", source), new URL("guide/Onest-OFL.txt", output));

// Validate the assets after Vite has rewritten their names for GitHub Pages.
const page = await read("index.html");
const assets = await readdir(new URL("guide/", output));
const font = assets.find(name => name.endsWith(".woff2"));
assert(font, "Missing Onest font");
assert(page.includes("city-prices") && page.includes('id="root"'), "Missing app mount points");
assert(!/<(script|img|source)\b[^>]*\bsrc(?:set)?="(?!\.\/guide\/)/i.test(page), "Unexpected external asset");
for (const [, file] of page.matchAll(/(?:href|src|srcset)="\.\/guide\/([^"]+)"/g)) {
  assert(file && assets.includes(file), "Broken asset reference: " + file);
}
assert(assets.some(name => name.startsWith("moscow-mobile-")), "Missing portrait skyline");
assert(assets.some(name => name.startsWith("new-home-")), "Missing guide image");
const cover = page.match(/<img[^>]+src="\.\/(guide\/moscow-[^"]+\.webp)"/);
assert(cover?.[1], "Missing cover image");
assert(page.includes("<!-- social-cover -->"), "Missing share metadata");
const tags = [
  '<meta property="og:image" content="https://cj-isus.github.io/avitolog/' + cover[1] + '">',
  '<meta property="og:image:alt" content="Три дома в летнем московском дворе">',
  '<meta name="twitter:card" content="summary_large_image">',
  '<link rel="preload" href="./guide/' + font + '" as="font" type="font/woff2" crossorigin>',
];
await writeFile(new URL("index.html", output), page.replace("<!-- social-cover -->", tags.join("\n  ")));
console.log("Built the illustrated landing and the offline comparison in site-dist.");
