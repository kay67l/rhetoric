// Packs a vault folder into src/demo/vault.json for the browser preview.
// Usage: node scripts/pack-demo.mjs <vault-folder>
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(process.argv[2]);
const files = {};
const dirs = [];
(function walk(d) {
  for (const e of fs.readdirSync(d, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    if (e.name.startsWith(".")) continue;
    const p = path.join(d, e.name);
    const rel = path.relative(root, p).split(path.sep).join("/");
    if (e.isDirectory()) {
      dirs.push(rel);
      walk(p);
    } else if (/\.(md|txt|json)$/i.test(e.name)) files[rel] = fs.readFileSync(p, "utf8");
  }
})(root);
fs.mkdirSync("src/demo", { recursive: true });
fs.writeFileSync("src/demo/vault.json", JSON.stringify({ name: path.basename(root), files, dirs }));
console.log(`${Object.keys(files).length} files, ${dirs.length} folders`);
