#!/usr/bin/env node
import { existsSync, lstatSync, readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { join } from "node:path";
import {
  PINNED_TREE,
  RELATIVE_BINARY,
  assertNoUntrustedCargoConfig,
  cargoArgs,
  cargoCommand,
  computeGitTree,
  copyVendorTree,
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
import { createHash } from "node:crypto";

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
    copyVendorTree(paths.vendorRoot, isolated.sourceDir);
    if (computeGitTree(isolated.sourceDir) !== PINNED_TREE) {
      throw new Error("vendored source drifted");
    }
    const built = spawnSync(
      cargoCommand(rust),
      cargoArgs(rust, [
        "build",
        "--release",
        "--locked",
        "--offline",
        "--manifest-path",
        join(isolated.sourceDir, "Cargo.toml"),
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
    const bytes = readFileSync(produced);
    ensureSafeDir(paths.cacheRoot, paths.repoRoot);
    ensureSafeDir(join(paths.cacheRoot, "bin"), paths.repoRoot);
    writeExclusiveAtomic(paths.binaryPath, bytes, 0o755, paths.repoRoot);
    const digest = createHash("sha256").update(bytes).digest("hex");
    writeExclusiveAtomic(paths.binaryDigestPath, `${digest}\n`, 0o600, paths.repoRoot);
    const installed = lstatSync(paths.binaryPath);
    if (installed.isSymbolicLink() || !installed.isFile() || installed.nlink > 1) {
      throw new Error("installed binary is not a regular exclusive file");
    }
    return {
      binaryPath: paths.binaryPath,
      relativeBinary: RELATIVE_BINARY,
      files: verified.files,
      commit: verified.pin.commit,
    };
  } finally {
    removeIsolatedBuildDirs(isolated);
  }
}

if (isCliEntrypoint(import.meta.url)) {
  try {
    const result = buildAiSlopLint();
    process.stdout.write(`${result.relativeBinary}\n`);
  } catch (error) {
    process.stderr.write(`ai-slop-lint build failed: ${publicErrorReason(error)}\n`);
    process.exitCode = 1;
  }
}
