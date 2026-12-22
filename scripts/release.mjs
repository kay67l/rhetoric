/**
 * Release helper, used by .github/workflows/build.yml.
 *
 *   node scripts/release.mjs check
 *     Fails if the version numbers disagree or CHANGELOG.md has no notes for this version.
 *     Prints the version.
 *   node scripts/release.mjs prepare <installers-dir> <out-dir>
 *     Copies the installers to <out-dir> under their public names, signs them for the in-app
 *     updater (needs TAURI_SIGNING_PRIVATE_KEY) and writes notes.md, SHA256SUMS and latest.json.
 */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFileSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";

const read = (f) => readFileSync(f, "utf8");

export function notesFor(changelog, version) {
  const parts = changelog.split(/^## +/m).slice(1);
  const hit = parts.find((p) => p.split("\n")[0].trim() === version);
  return hit ? hit.slice(hit.indexOf("\n") + 1).trim() : "";
}

export function checkVersion() {
  const version = JSON.parse(read("package.json")).version;
  const others = {
    "src-tauri/tauri.conf.json": JSON.parse(read("src-tauri/tauri.conf.json")).version,
    "src-tauri/Cargo.toml": /^version = "(.+)"$/m.exec(read("src-tauri/Cargo.toml"))?.[1],
  };
  for (const [file, v] of Object.entries(others)) {
    if (v !== version) throw new Error(`package.json says ${version} but ${file} says ${v}`);
  }
  if (!notesFor(read("CHANGELOG.md"), version)) throw new Error(`CHANGELOG.md has no "## ${version}" section`);
  return version;
}

/** Public file name for each installer the build makes, and the updater target it serves. */
export const INSTALLERS = [
  { match: /\.rpm$/, name: (v) => `rhetoric-${v}-1.x86_64.rpm`, target: "linux-x86_64-rpm" },
  { match: /\.AppImage$/, name: (v) => `rhetoric-${v}-x86_64.AppImage`, target: "linux-x86_64-appimage" },
  { match: /-setup\.exe$/, name: (v) => `rhetoric-${v}-windows-setup.exe`, target: "windows-x86_64-nsis" },
  { match: /\.msi$/, name: (v) => `rhetoric-${v}-windows.msi`, target: "windows-x86_64-msi" },
];

export function prepare(from, out, repo) {
  const version = checkVersion();
  const notes = notesFor(read("CHANGELOG.md"), version);
  const found = readdirSync(from, { recursive: true }).map(String);
  mkdirSync(out, { recursive: true });
  // A key pasted into GitHub's secret box can pick up line breaks, which the signer rejects.
  const env = { ...process.env, TAURI_SIGNING_PRIVATE_KEY: (process.env.TAURI_SIGNING_PRIVATE_KEY ?? "").trim() };
  const sums = [];
  const platforms = {};
  for (const kind of INSTALLERS) {
    const files = found.filter((f) => kind.match.test(f) && basename(f).includes(version));
    if (files.length !== 1) throw new Error(`Expected one ${kind.match} for ${version}, found ${files.length}`);
    const name = kind.name(version);
    const path = join(out, name);
    copyFileSync(join(from, files[0]), path);
    sums.push(`${createHash("sha256").update(readFileSync(path)).digest("hex")}  ${name}`);
    execFileSync("npx", ["tauri", "signer", "sign", path], { env, stdio: ["ignore", "ignore", "inherit"] });
    platforms[kind.target] = {
      signature: read(`${path}.sig`).trim(),
      url: `https://github.com/${repo}/releases/download/v${version}/${name}`,
    };
  }
  writeFileSync(join(out, "SHA256SUMS"), `${sums.join("\n")}\n`);
  writeFileSync(join(out, "notes.md"), `${notes}\n`);
  writeFileSync(join(out, "latest.json"), `${JSON.stringify({ version, notes, pub_date: new Date().toISOString(), platforms }, null, 2)}\n`);
}

if (process.argv[1]?.endsWith("release.mjs")) {
  const [cmd, from, out] = process.argv.slice(2);
  if (cmd === "check") console.log(checkVersion());
  else if (cmd === "prepare" && from && out && process.env.GITHUB_REPOSITORY) prepare(from, out, process.env.GITHUB_REPOSITORY);
  else {
    console.error("usage: release.mjs check | prepare <installers-dir> <out-dir>   (prepare needs GITHUB_REPOSITORY)");
    process.exit(2);
  }
}
