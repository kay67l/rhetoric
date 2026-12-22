// Builds the voice program twice and puts both next to the app:
//   rhetoric-voice        for processors with AVX2 (most since about 2013), fast
//   rhetoric-voice-basic  for every other 64-bit processor, slower
// By default the speech engine is compiled for the exact processor of the build
// machine, which then crashes on other computers. So every option is set here.
// `--stub` writes empty files instead, for jobs that only run the app's tests.
import { spawn, execFileSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const triple = execFileSync("rustc", ["-vV"], { encoding: "utf8" }).match(/host: (\S+)/)[1];
const exe = process.platform === "win32" ? ".exe" : "";
const out = join(root, "src-tauri", "binaries");
mkdirSync(out, { recursive: true });

const flags = (fast) => ({
  GGML_NATIVE: "OFF",
  GGML_SSE42: "ON",
  ...Object.fromEntries(["GGML_AVX", "GGML_AVX2", "GGML_BMI2", "GGML_FMA", "GGML_F16C"].map((k) => [k, fast ? "ON" : "OFF"])),
  ...Object.fromEntries(["GGML_AVX_VNNI", "GGML_AVX512", "GGML_AVX512_VBMI", "GGML_AVX512_VNNI", "GGML_AVX512_BF16", "GGML_AMX_TILE", "GGML_AMX_INT8", "GGML_AMX_BF16"].map((k) => [k, "OFF"])),
});

const build = (name, fast) =>
  new Promise((done, fail) => {
    const to = join(out, `${name}-${triple}${exe}`);
    if (process.argv.includes("--stub")) {
      if (!existsSync(to)) writeFileSync(to, "");
      return done();
    }
    const target = join(root, "voice", "target", fast ? "fast" : "basic");
    const env = { ...process.env, ...flags(fast), CARGO_TARGET_DIR: target };
    if (exe) env.RUSTFLAGS = "-C target-feature=+crt-static"; // no Visual C++ runtime needed on the user's PC
    spawn("cargo", ["build", "--release", "--locked"], { cwd: join(root, "voice"), env, stdio: "inherit" }).on("error", fail).on("close", (code) => {
      if (code) return fail(new Error(`building ${name} failed`));
      copyFileSync(join(target, "release", `rhetoric-voice${exe}`), to);
      done();
    });
  });

await Promise.all([build("rhetoric-voice", true), build("rhetoric-voice-basic", false)]);
