#!/usr/bin/env node
import { chmodSync, copyFileSync, existsSync, mkdirSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  binaryPath,
  cacheRoot,
  cargoArgs,
  cargoCommand,
  resolveRust,
  vendorRoot,
  verifyVendor,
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
  mkdirSync(dirname(binaryPath), { recursive: true });
  mkdirSync(targetDir, { recursive: true });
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
      env: {
        ...process.env,
        ...rust.env,
        CARGO_TARGET_DIR: targetDir,
        CARGO_NET_OFFLINE: "true",
      },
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
  copyFileSync(produced, binaryPath);
  chmodSync(binaryPath, 0o755);
  return { binaryPath, files: verified.files, commit: verified.pin.commit };
}

const invoked = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invoked) {
  try {
    const result = buildAiSlopLint();
    process.stdout.write(`${result.binaryPath}\n`);
  } catch (error) {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
    process.exitCode = 1;
  }
}
