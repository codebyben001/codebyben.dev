#!/usr/bin/env node
import { chmodSync, existsSync, lstatSync, readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { join } from "node:path";
import {
  assertNoUntrustedCargoConfig,
  cargoArgs,
  cargoCommand,
  createIsolatedBuildDirs,
  ensureSafeDir,
  isolatedBuildEnv,
  isCliEntrypoint,
  pathsFor,
  publicErrorReason,
  removeIsolatedBuildDirs,
  resolveRust,
  verifyVendor,
  writeExclusiveAtomic,
} from "./ai-slop-lint-lib.mjs";

export function buildAiSlopLint(root) {
  const paths = pathsFor(root);
  const verified = verifyVendor(paths.repoRoot);
  const rust = resolveRust();
  if (!rust) {
    throw new Error("Rust 1.85.0 or newer is required to build the pinned ai-slop-lint source");
  }
  const isolated = createIsolatedBuildDirs();
  try {
    assertNoUntrustedCargoConfig(isolated.root, isolated.cargoHome);
    const built = spawnSync(
      cargoCommand(rust),
      cargoArgs(rust, [
        "build",
        "--release",
        "--locked",
        "--offline",
        "--manifest-path",
        join(paths.vendorRoot, "Cargo.toml"),
        "--bin",
        "ai-slop-lint",
      ]),
      {
        cwd: isolated.root,
        encoding: "utf8",
        env: isolatedBuildEnv({
          ...rust.env,
          CARGO_HOME: isolated.cargoHome,
          CARGO_TARGET_DIR: isolated.targetDir,
        }),
      },
    );
    if (built.status !== 0) {
      throw new Error("ai-slop-lint build failed");
    }
    const produced = join(
      isolated.targetDir,
      "release",
      process.platform === "win32" ? "ai-slop-lint.exe" : "ai-slop-lint",
    );
    if (!existsSync(produced)) throw new Error("ai-slop-lint build failed");
    const producedStat = lstatSync(produced);
    if (producedStat.isSymbolicLink() || !producedStat.isFile()) {
      throw new Error("release binary is not a regular file");
    }
    ensureSafeDir(paths.cacheRoot, paths.repoRoot);
    ensureSafeDir(join(paths.cacheRoot, "bin"), paths.repoRoot);
    writeExclusiveAtomic(paths.binaryPath, readFileSync(produced), 0o755, paths.repoRoot);
    const installed = lstatSync(paths.binaryPath);
    if (installed.isSymbolicLink() || !installed.isFile() || installed.nlink > 1) {
      throw new Error("installed binary is not a regular exclusive file");
    }
    chmodSync(paths.binaryPath, 0o755);
    return { binaryPath: paths.binaryPath, files: verified.files, commit: verified.pin.commit };
  } finally {
    removeIsolatedBuildDirs(isolated);
  }
}

if (isCliEntrypoint(import.meta.url)) {
  try {
    const result = buildAiSlopLint();
    process.stdout.write(`${result.binaryPath}\n`);
  } catch (error) {
    process.stderr.write(`ai-slop-lint build failed: ${publicErrorReason(error)}\n`);
    process.exitCode = 1;
  }
}
