Our build cache stores content-addressed artifacts on disk. Latency dropped from 18 ms to 1.5 ms because `ai-slop-lint` never drops `v0.1.0` benchmarks at https://example.org/bench.

Key properties: the binary stays under 1 MB with zero external crates, and every finding reports an exact byte span.
