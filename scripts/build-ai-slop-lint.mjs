#!/usr/bin/env node
import { existsSync, lstatSync, mkdirSync, readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { join } from "node:path";
import {
  PINNED_TREE,
  assertNoUntrustedCargoConfig,
  cargoArgs,
  cargoCommand,
  computeGitTree,
  copyVendorTree,
  createIsolatedBuildDirs,
  isolatedBuildEnv,
  isCliEntrypoint,
  pathsFor,
  publicErrorReason,
  removeIsolatedBuildDirs,
  resolveRust,
  verifyVendor,
  writeExclusiveAtomic,
} from "./ai-slop-lint-lib.mjs";

let activeSession = null;

function compileSession(root) {
  const paths = pathsFor(root);
  const verified = verifyVendor(paths.repoRoot);
  const rust = resolveRust(paths.repoRoot);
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
          RUSTC: rust.rustc,
        }),
      },
    );
    if (built.error || built.status !== 0) {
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
    const binDir = join(isolated.root, "bin");
    const inputDir = join(isolated.root, "inputs");
    mkdirSync(binDir, { recursive: true, mode: 0o700 });
    mkdirSync(inputDir, { recursive: true, mode: 0o700 });
    const binaryPath = join(
      binDir,
      process.platform === "win32" ? "ai-slop-lint.exe" : "ai-slop-lint",
    );
    writeExclusiveAtomic(binaryPath, readFileSync(produced), 0o755, isolated.root);
    const installed = lstatSync(binaryPath);
    if (installed.isSymbolicLink() || !installed.isFile() || installed.nlink > 1) {
      throw new Error("installed binary is not a regular exclusive file");
    }
    return {
      ...isolated,
      binaryPath,
      inputDir,
      files: verified.files,
      commit: verified.pin.commit,
      rootPath: paths.repoRoot,
    };
  } catch (error) {
    removeIsolatedBuildDirs(isolated);
    throw error;
  }
}

export function buildAiSlopLint(root) {
  const session = compileSession(root);
  removeIsolatedBuildDirs(session);
  return {
    files: session.files,
    commit: session.commit,
    privateBuild: true,
  };
}

export function acquireSessionBinary(root) {
  const paths = pathsFor(root);
  if (activeSession && activeSession.rootPath === paths.repoRoot) {
    return activeSession;
  }
  if (activeSession) releaseSessionBinary();
  activeSession = compileSession(root);
  return activeSession;
}

export function releaseSessionBinary() {
  if (!activeSession) return;
  removeIsolatedBuildDirs(activeSession);
  activeSession = null;
}

function cleanupSession() {
  releaseSessionBinary();
}

process.on("exit", cleanupSession);

export function writeSessionInput(session, name, bytes) {
  const destination = join(session.inputDir, name);
  writeExclusiveAtomic(destination, bytes, 0o600, session.root, { allowReplace: true });
  return destination;
}

if (isCliEntrypoint(import.meta.url)) {
  try {
    const result = buildAiSlopLint();
    process.stdout.write(
      `private session build succeeded (${result.files} pinned files, commit ${result.commit})\n`,
    );
  } catch (error) {
    process.stderr.write(`ai-slop-lint build failed: ${publicErrorReason(error)}\n`);
    process.exitCode = 1;
  }
}
