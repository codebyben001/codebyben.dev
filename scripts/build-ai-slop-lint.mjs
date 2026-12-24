#!/usr/bin/env node
import { chmodSync, existsSync, lstatSync, readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { join } from "node:path";
import {
  binaryPath,
  cacheRoot,
  cargoArgs,
  cargoCommand,
  ensureSafeDir,
  isolatedBuildEnv,
  isCliEntrypoint,
  resolveRust,
  vendorRoot,
  verifyVendor,
  writeExclusiveAtomic,
} from "./ai-slop-lint-lib.mjs";

export function buildAiSlopLint() {
  const verified = verifyVendor();
  const rust = resolveRust();
  if (!rust) {
    throw new Error(
      "Rust 1.85.0 or newer is required to build the pinned ai-slop-lint source. The default toolchain is left unchanged.",
    );
  }
  const targetDir = join(cacheRoot, "target");
  const cargoHome = join(cacheRoot, "cargo-home");
  ensureSafeDir(cacheRoot);
  ensureSafeDir(join(cacheRoot, "bin"));
  ensureSafeDir(targetDir);
  ensureSafeDir(cargoHome);
  const built = spawnSync(
    cargoCommand(rust),
    cargoArgs(rust, [
      "build",
      "--release",
      "--locked",
      "--offline",
      "--manifest-path",
      join(vendorRoot, "Cargo.toml"),
      "--bin",
      "ai-slop-lint",
    ]),
    {
      cwd: vendorRoot,
      encoding: "utf8",
      env: isolatedBuildEnv({
        ...rust.env,
        CARGO_HOME: cargoHome,
        CARGO_TARGET_DIR: targetDir,
      }),
    },
  );
  if (built.status !== 0) {
    throw new Error(built.stderr || built.stdout || "ai-slop-lint build failed");
  }
  const produced = join(
    targetDir,
    "release",
    process.platform === "win32" ? "ai-slop-lint.exe" : "ai-slop-lint",
  );
  if (!existsSync(produced)) throw new Error("release binary was not produced");
  const producedStat = lstatSync(produced);
  if (producedStat.isSymbolicLink() || !producedStat.isFile()) {
    throw new Error("release binary is not a regular file");
  }
  writeExclusiveAtomic(binaryPath, readFileSync(produced), 0o755);
  const installed = lstatSync(binaryPath);
  if (installed.isSymbolicLink() || !installed.isFile() || installed.nlink > 1) {
    throw new Error("installed binary is not a regular exclusive file");
  }
  chmodSync(binaryPath, 0o755);
  return { binaryPath, files: verified.files, commit: verified.pin.commit };
}

if (isCliEntrypoint(import.meta.url)) {
  try {
    const result = buildAiSlopLint();
    process.stdout.write(`${result.binaryPath}\n`);
  } catch (error) {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
    process.exitCode = 1;
  }
}
