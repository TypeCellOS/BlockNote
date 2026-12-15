import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  copyFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import { delimiter, join, resolve } from "node:path";

// Weavon v0.3.1. Build the locked upstream workspace, including its matching
// wrapper, rather than downloading a precompiled wasm with fewer formats.
const revision = "0ce19776ae9622901799575d434fa10d1dd47cd8";
const archiveHash =
  "a578d0fa95bae49883805fd0ae93cfdc15c0805141f0d4e7777e896783fcc187";
const toolchain = "1.99.1";
const target = "wasm32-unknown-unknown";
const packageDir = resolve(import.meta.dirname, "..");
const cache = join(packageDir, "node_modules", ".cache", "weavon");
// Weavon 0.3.1 drops native diagnostics at the WASM boundary, even in
// convert_with_log. Reject lossy PDF text before returning the bytes.
const checkedConversion = `result.and_then(|output| {
        if context.diagnostics().iter().any(|d| {
            matches!(d.code.as_str(), "W_PDF_GLYPH_MISSING" | "W_PDF_SCRIPT_NEEDS_SHAPER")
        }) {
            return Err(Failure::Convert("unsupported-pdf-text".into()));
        }
        Ok((output, context))
    })`;
const patchHash = createHash("sha256")
  .update(checkedConversion)
  .digest("hex")
  .slice(0, 12);
const source = join(cache, `weavon-${revision}-${patchHash}`);
const cargoTarget = join(cache, "target");
const pkg = join(packageDir, "pkg");

// Keep the caller's toolchain first. The default rustup install directory
// may not be on PATH in non-interactive shells or after CI bootstrapping.
const env = {
  ...process.env,
  PATH: [process.env.PATH, join(homedir(), ".cargo", "bin")]
    .filter(Boolean)
    .join(delimiter),
};

if (spawnSync("rustup", ["--version"], { env }).error?.code === "ENOENT") {
  if (process.platform === "win32" || (!env.CI && !env.VERCEL)) {
    throw new Error(
      "Install rustup (https://rustup.rs) to build the import-export WASM.",
    );
  }
  const installer = await fetch("https://sh.rustup.rs");
  if (!installer.ok) {
    throw new Error(`Could not download rustup (${installer.status}).`);
  }
  execFileSync(
    "sh",
    ["-s", "--", "-y", "--default-toolchain", "none", "--no-modify-path"],
    { input: await installer.text(), stdio: ["pipe", "inherit", "inherit"] },
  );
}

mkdirSync(cache, { recursive: true });
const staging = mkdtempSync(join(cache, "build-"));
try {
  if (!existsSync(source)) {
    const response = await fetch(
      `https://codeload.github.com/weavon/weavon/tar.gz/${revision}`,
    );
    if (!response.ok) {
      throw new Error(`Could not download Weavon source (${response.status}).`);
    }
    const archive = Buffer.from(await response.arrayBuffer());
    if (createHash("sha256").update(archive).digest("hex") !== archiveHash) {
      throw new Error(
        "The Weavon source archive does not match the pinned checksum.",
      );
    }
    execFileSync("tar", ["-xzf", "-", "-C", staging], {
      input: archive,
      stdio: ["pipe", "inherit", "inherit"],
    });
    const extracted = join(staging, `weavon-${revision}`);
    const api = join(extracted, "crates", "weavon-wasm", "src", "api.rs");
    const original = readFileSync(api, "utf8");
    const patched = original.replace(
      "result.map(|output| (output, context))",
      checkedConversion,
    );
    if (patched === original) {
      throw new Error("Could not apply the Weavon PDF diagnostic check.");
    }
    writeFileSync(api, patched);
    try {
      renameSync(extracted, source);
    } catch (error) {
      // Another build may have extracted the same immutable revision.
      if (error.code !== "ENOTEMPTY" && error.code !== "EEXIST") {
        throw error;
      }
    }
  }

  execFileSync(
    "rustup",
    [
      "toolchain",
      "install",
      toolchain,
      "--profile",
      "minimal",
      "--target",
      target,
    ],
    { env, stdio: "inherit" },
  );
  execFileSync(
    "cargo",
    [
      `+${toolchain}`,
      "build",
      "--locked",
      "-p",
      "weavon-wasm",
      "--target",
      target,
      "--target-dir",
      cargoTarget,
      "--profile",
      "dist",
      "--features",
      "pdf,office,academic",
    ],
    { cwd: source, env, stdio: "inherit" },
  );

  const wrapper = join(source, "crates", "weavon-wasm", "js");
  // Match upstream's published notices for bundled fonts and other assets.
  for (const file of [
    "LICENSE-MIT",
    "LICENSE-APACHE",
    "THIRD_PARTY_NOTICES.md",
    "third_party/licences",
  ]) {
    cpSync(join(source, file), join(pkg, file), { recursive: true });
  }
  const license = readFileSync(join(source, "LICENSE-MIT"), "utf8");
  writeFileSync(
    join(staging, "weavon.mjs"),
    `/*!\n${license.trimEnd()}\n*/\n${readFileSync(join(wrapper, "weavon.mjs"), "utf8")}`,
  );
  copyFileSync(join(wrapper, "weavon.d.ts"), join(staging, "weavon.d.mts"));
  copyFileSync(
    join(cargoTarget, target, "dist", "weavon_wasm.wasm"),
    join(staging, "weavon_wasm.wasm"),
  );
  for (const file of ["weavon.mjs", "weavon.d.mts", "weavon_wasm.wasm"]) {
    renameSync(join(staging, file), join(pkg, file));
  }
} finally {
  rmSync(staging, { recursive: true, force: true });
}
