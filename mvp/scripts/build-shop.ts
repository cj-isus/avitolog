import { createZip } from "@aklinker1/zero-zip";
import { build } from "vite";
import { mkdir, readFile, readdir, unlink, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";

const source = new URL("../shop/", import.meta.url);
const output = new URL("../site-dist/app/", import.meta.url);
const noticeDir = new URL("../public/licenses/", import.meta.url);
const read = (file: string, base = output) => readFile(new URL(file, base), "utf8");

type Credit = { lockPath: string; name: string; version: string; files: { copiedPath: string }[] };

export async function buildShop() {
  await build({
    configFile: fileURLToPath(new URL("../vite.demo.config.ts", import.meta.url)),
    root: fileURLToPath(source),
    mode: "buyer",
    build: { outDir: fileURLToPath(output), assetsInlineLimit: 0, assetsDir: "assets" },
  });

  // The same built UI runs on Pages and in Chrome. Only the extension adds
  // a toolbar action and user-initiated, tab-scoped listing capture.
  const inventory: Credit[] = JSON.parse(await read("manifest.json", noticeDir)).packages;
  const packages: string[] = JSON.parse(await read("dependencies.json"));
  assert(packages.includes("node_modules/react"), "Missing buyer bundle report");
  const credits = [await read("../../landing/assets/Onest-OFL.txt", source)];
  for (const name of packages) {
    const pkg = inventory.find(item => item.lockPath === name);
    assert(pkg?.files.length, "Missing buyer license for " + name);
    credits.push(pkg.name + " " + pkg.version);
    for (const file of pkg.files) credits.push(await read(file.copiedPath, noticeDir));
  }
  await writeFile(new URL("NOTICE.txt", output), credits.join("\n\n"));
  await unlink(new URL("dependencies.json", output));

  const archive = createZip({ level: 9 });
  const manifest = await read("extension/manifest.json", source);
  const extension = JSON.parse(manifest);
  assert.equal(extension.manifest_version, 3);
  assert.deepEqual(extension.permissions, ["activeTab", "scripting", "sidePanel"]);
  assert(!extension.host_permissions && !extension.content_scripts);
  assert.equal(extension.side_panel.default_path, "index.html");
  assert.equal(extension.background.service_worker, "worker.js");
  archive.addFile("manifest.json", manifest);
  archive.addFile("worker.js", await read("extension/worker.js", source));
  archive.addFile("icon.png", await readFile(new URL("../../landing/assets/avitolog.png", source)));
  const assets = await readdir(new URL("assets/", output));
  const index = await read("index.html");
  assert(index.includes('<div id="root"'));
  assert(!/<script\b(?![^>]*src="\.\/assets\/)[^>]*>/i.test(index), "Inline or external extension script");
  for (const [, ref] of index.matchAll(/(?:href|src)="([^"]+)"/g)) {
    assert(ref?.startsWith("./assets/") && assets.includes(ref.slice(9)), "Unexpected extension asset " + ref);
  }
  archive.addFile("index.html", index);
  archive.addFile("NOTICE.txt", await read("NOTICE.txt"));
  for (const asset of assets.sort()) {
    assert(/^[\w-]+\.(css|js|woff2|svg|png)$/.test(asset), "Unexpected extension output " + asset);
    archive.addFile("assets/" + asset, await readFile(new URL("assets/" + asset, output)));
  }
  const zip = await archive.toBuffer();
  const download = new URL("../download/", output);
  await mkdir(download, { recursive: true });
  await writeFile(new URL("avitolog-chrome.zip", download), zip);
  console.log("Packaged buyer panel " + extension.version + " (" + zip.length + " bytes)");
}
