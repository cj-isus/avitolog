import { build } from "vite";
import { buildShop } from "./build-shop.ts";
import { cp, mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";

const source = new URL("../../landing/", import.meta.url);
const output = new URL("../site-dist/", import.meta.url);

// The static cover, navigation and guide stay visible before JS loads.
await build({
  configFile: fileURLToPath(new URL("../vite.demo.config.ts", import.meta.url)),
  root: fileURLToPath(source),
  mode: "landing",
  build: {
    outDir: fileURLToPath(output),
    assetsInlineLimit: 0,
    assetsDir: "guide",
    rolldownOptions: {
      input: {
        product: fileURLToPath(new URL("index.html", source)),
        rent: fileURLToPath(new URL("rent/index.html", source)),
      },
    },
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
const rent = await read("rent/index.html");
assert(rent.includes("city-prices") && rent.includes('id="root"'), "Missing rental demo");
assert(page.includes('id="examples"') && page.includes('id="install"'), "Missing buying guide");
assert(page.includes('href="./download/avitolog-chrome.zip"'), "Missing download link");
for (const html of [page, rent]) {
  assert(!/<(script|img|source)\b[^>]*\bsrc(?:set)?="(?!\.\.?\/guide\/)/i.test(html), "Unexpected external asset");
  for (const [, file] of html.matchAll(/(?:href|src|srcset)="\.\.?\/guide\/([^"]+)"/g)) {
    assert(file && assets.includes(file), "Broken asset reference: " + file);
  }
}
for (const stem of ["moscow-mobile", "new-home", "goods"]) {
  assert(assets.some(name => name.startsWith(stem + "-")), "Missing illustration " + stem);
}
const cover = page.match(/<img[^>]+src="\.\/(guide\/market-[^"]+\.webp)"/);
const city = rent.match(/<img[^>]+src="\.\.\/(guide\/moscow-[^"]+\.webp)"/);
assert(cover?.[1] && city?.[1], "Missing cover image");
assert(page.includes("<!-- social-cover -->"), "Missing share metadata");
const tags = [
  '<meta property="og:image" content="https://cj-isus.github.io/avitolog/' + cover[1] + '">',
  '<meta property="og:image:alt" content="Ноутбук, наушники и фотоаппарат в одной коробке. Рядом рыжий кот.">',
  '<meta name="twitter:card" content="summary_large_image">',
  '<link rel="preload" href="./guide/' + font + '" as="font" type="font/woff2" crossorigin>',
];
await writeFile(new URL("index.html", output), page.replace("<!-- social-cover -->", tags.join("\n  ")));
await writeFile(new URL("rent/index.html", output), rent.replace("/assets/moscow.webp", "/" + city[1]));
await buildShop();
console.log("Built shopping guide, Chrome ZIP, web app and both versions of the rental example.");
