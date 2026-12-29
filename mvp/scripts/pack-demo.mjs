import { readFile, writeFile, unlink } from "node:fs/promises";
import assert from "node:assert/strict";

const root = new URL("../demo-dist/", import.meta.url);
const notices = new URL("../public/licenses/", import.meta.url);
const read = (file, base = root) => readFile(new URL(file, base), "utf8");
const manifest = JSON.parse(await read("manifest.json", notices));
const packages = JSON.parse(await read("dependencies.json"));
assert(packages.includes("node_modules/react"), "Missing dependency inventory");

const credits = [
  "Images from Pexels: 1643383, 1571468, 6585759",
  await read("../../landing/assets/Onest-OFL.txt"),
];
for (const name of packages) {
  const pkg = manifest.packages.find(p => p.lockPath === name);
  assert(pkg?.files.length, "Missing license for " + name);
  credits.push(pkg.name + " " + pkg.version);
  for (const file of pkg.files) credits.push(await read(file.copiedPath, notices));
}

let html = await read("index.html");
// Vite may emit favicons separately even below assetsInlineLimit.
const icon = html.match(/<link rel="icon" href="(\.\/assets\/house-[\w-]+\.svg)"/);
if (icon) {
  const uri = "data:image/svg+xml;base64," + Buffer.from(await read(icon[1])).toString("base64");
  html = html.replace(icon[1], uri);
  await unlink(new URL(icon[1], root));
}
const js = html.match(/<script [^>]*src="(\.\/assets\/[\w.-]+\.js)"[^>]*><\/script>/);
const css = html.match(/<link [^>]*href="(\.\/assets\/[\w.-]+\.css)"[^>]*>/);
assert(js && css, "Expected one Vite entry and one stylesheet");
const script = (await read(js[1])).replace(/<\/script/gi, "<\\/script");
const style = await read(css[1]);
const licenses = credits.join("\n\n").replaceAll("&", "&amp;").replaceAll("<", "&lt;");
html = html.replace(js[0], () => '<script type="module">' + script + '</script>')
  .replace(css[0], () => "<style>" + style + "</style>")
  .replace("</body>", () => '<template id="third-party-notices">' + licenses + "</template></body>");
assert(!/<(?:script|link)\b[^>]*\b(?:src|href)="(?!data:)/i.test(html), "Unexpected external asset");
assert(!/127\.0\.0\.1:4180|imap\.yandex|chrome-extension:|\/api\/mail|\/@fs\//i.test(html), "Unexpected runtime dependency");
assert.equal(html.match(/data:image\/jpeg;base64,/g)?.length, 3, "Missing inline apartment photos");
assert.match(html, /data:font\/woff2;base64,/, "Missing inline typeface");
assert.match(html, /rel="icon" href="data:image\/svg\+xml/, "Missing inline favicon");
assert.doesNotMatch(html, /house-[\w-]+\.svg/, "Logo still references an external file");
assert.ok((html.match(/data:image\/svg\+xml/g) ?? []).length >= 2, "Missing inline brand mark");
await writeFile(new URL("index.html", root), html);
for (const file of [js[1], css[1], "dependencies.json"]) await unlink(new URL(file, root));
console.log("demo-dist/index.html", Buffer.byteLength(html), "bytes,", packages.length, "third-party notices included");
