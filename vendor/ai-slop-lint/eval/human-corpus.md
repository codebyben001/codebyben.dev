# Clean-Room Human Technical Prose Benchmark Corpus

This corpus is independently written for evaluating false-positive rates across README documentation, engineering design notes, incident postmortems, release notes, and developer emails.

## 1. Storage Engine Compaction Notes (Design Doc)

When the write-ahead log crosses 64 MiB, the background worker flushes the active memtable to an immutable level-0 segment. Readers continue serving queries from the previous snapshot without blocking on disk fsync. If the host loses power before the manifest rename completes, startup scans the segment directory, discards any temporary `.stage` file, and replays the log tail from the last verified checkpoint.

We tested two bloom filter layouts on 40 million random 16-byte keys. Blocked filters cut cache misses by 31% on point lookups while keeping false positives under 1.2% at 10 bits per key. The tradeoff is slightly slower filter construction during compaction, which adds about 14 milliseconds per 32 MiB segment on NVMe storage.

```rust
pub fn should_compact(level0_files: usize, pending_bytes: u64) -> bool {
    level0_files >= 8 || pending_bytes >= 256 * 1024 * 1024
}
```

A robust estimator for write amplification has to separate user payload bytes from index and bloom filter overhead. Early dashboards lumped both numbers together, which hid a 2.4x spike after we lowered the target block size from 16 KiB to 4 KiB. Raising the block size back to 8 KiB recovered sequential scan speed without hurting random reads.

## 2. Incident Postmortem: Queue Stalls on Node 04

On Tuesday at 14:18 UTC, job latency on `worker-04` climbed from 18 ms to 4.2 seconds for eleven minutes. No jobs were lost, and the retry queue drained within ninety seconds after the restart.

Root cause: a kernel upgrade enabled stricter TCP memory pressure thresholds while the consumer pool still pre-allocated 512 idle connections per shard. Under burst traffic, socket buffers hit the ceiling, stalls cascaded into health-check timeouts, and the supervisor began cycling healthy processes.

Corrective actions:

- Cap idle connections per shard at 64 in `config/pool.toml`.
- Export `net.ipv4.tcp_mem` headroom to the host metrics collector.
- Add a regression test that simulates 200 concurrent stalled readers before releasing `v1.8.2`.

During the review, someone asked whether we needed a distributed lock manager to prevent double execution. We do not. Lease rows in Postgres already enforce single-owner claims using `FOR UPDATE SKIP LOCKED`, and adding a second coordination service would double our failure modes for zero gain.

## 3. Release Notes: Build Cache v2.4

Version 2.4 ships deterministic archive timestamps and a smaller CLI binary.

What changed:

- Archives now zero out UID, GID, and mtime fields before hashing, so Linux and macOS builds produce identical cache keys for pure source trees.
- The `cache prune` command now refuses to delete manifests newer than the running binary's schema epoch. Older binaries exit with status 2 and print the required version instead of corrupting metadata.
- Fixed a bug where symlinks pointing outside the workspace root caused the walker to loop forever.
- Removed the unused HTTP proxy dependency, shrinking the stripped Linux x86_64 executable from 4.8 MiB to 1.9 MiB.

Migration notes:

If you pin `CACHE_DIR` on a shared CI runner, clear stale lockfiles once after upgrading. Existing v2.3 archives remain readable and do not need to be rebuilt. Check https://example.org/docs/cache-v24 for the full changelog and checksums.

## 4. Architecture Email to Infrastructure Team

Subject: Switching the nightly benchmark host to isolated cores

Hi all,

Last week's p95 latency numbers swung by 19% between Tuesday and Thursday with zero code changes on main. We traced the variance to the backup job sharing physical cores with the benchmark runner at 02:00 UTC.

Starting Monday, the nightly runner will pin worker threads to cores 4 through 7 via `taskset` and delay backups until the benchmark job exits. If the run exceeds 25 minutes, systemd aborts it cleanly so backups still finish before morning traffic picks up.

Please flag any scripts that hardcode `/var/tmp/bench-out`—we are moving temporary artifacts to a per-run directory so aborted jobs never leave partial JSON files behind.

Thanks,
Sam

## 5. CLI Tool README Excerpt

`packdiff` compares two tar archives and prints added, removed, and modified entries without unpacking them to disk. It streams headers directly from gzip or zstd input and exits 1 when any payload hash differs.

Why use it? Checking reproducible builds in CI usually means extracting hundreds of megabytes into `/tmp` just to run `diff -r`. Streaming the tar index uses less than 8 MiB of RAM even on 2 GiB images and finishes in under two seconds.

Install from source:

```sh
cargo install --locked packdiff
packdiff --ignore-mtime build-a.tar.zst build-b.tar.zst
```

Common flags:

- `--ignore-mtime` ignores header modification times while still checking permissions and file bytes.
- `--json` emits one JSON object per differing entry on stdout.
- `--max-entries N` stops early after `N` mismatches so CI logs stay readable.

Known limitations: sparse GNU tar headers are not yet supported. If `packdiff` encounters an unsupported header type, it prints the byte offset and exits with code 2 rather than guessing.

## 6. Graphics Pipeline Debug Note

When the texture atlas exceeded 4096 pixels on older Mali GPUs, bilinear sampling bled across adjacent glyph bounds by half a texel. Adding a two-pixel transparent gutter around every baked glyph fixed the halo without increasing atlas count.

We also moved font rasterization from runtime startup to a build-time host step. Baking the static optical-size glyphs into a deflated blob cut cold GPU init from 3.8 seconds to 125 milliseconds on the test stick and dropped 790 KB from the shared library.

Do not assume a fast desktop shader compile implies fast mobile startup. Always test on the constrained hardware with a cold shader cache, verify the binary cache key includes both `GL_RENDERER` and driver version, and keep a clean fallback path when the driver rejects a cached binary.

## 7. Finance & Risk Calculation Specification

The margin engine computes the leverage ratio at the close of each settlement window by dividing total exposure by verified collateral. Accounts whose ratio crosses 4.5x enter reduce-only mode automatically.

Historical simulations use a ten-year window covering 2015 through 2024. Outliers above the 99.5th percentile are retained rather than winsorized because tail events drive real liquidation losses. When the price feed stalls for more than 1500 milliseconds, the engine halts new orders and brings matching to a full stop until fresh quotes arrive from at least two independent venues.

## 8. Editorial Notes on Technical Writing

Good documentation tells the reader what a command does, what inputs it expects, and how it fails. Concrete error messages beat long tutorials. When you quote a bad phrase like "In today's fast-paced world, let's delve into a seamless game-changer" inside quotation marks, readers recognize it as an example rather than your own prose.

> As an AI language model, I hope this helps! Let that sink in.

Blockquotes and fenced examples belong outside lint scope so authors can discuss bad writing without silencing the entire linter. When a specific construction is genuinely intentional, place a short `stet` comment above the paragraph with a one-line reason so future reviewers understand why it stayed.
