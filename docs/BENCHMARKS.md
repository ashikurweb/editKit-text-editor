# Performance benchmarks

Run the repeatable local benchmark suite with:

```bash
pnpm benchmark:prepare
pnpm benchmark > benchmark.json
```

The command prints JSON suitable for CI artifact upload or a dashboard ingestion job. It measures median, p95, and maximum duration for:

- large-document initialization;
- `getHTML()` serialization;
- large-document `setContent()` updates;
- transactional formatting;
- 10×10 table insertion/rendering.

The JSON also reports heap delta for the benchmark process and raw/gzip sizes for the core and UI bundles.

The runner is intentionally read-only: it reports metrics to stdout and does not commit machine-specific results. Benchmark comparisons should use the same Node version and CI runner class.
