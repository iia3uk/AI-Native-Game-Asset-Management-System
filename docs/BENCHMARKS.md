# Catalog benchmark

Run `npm run benchmark -- 1000 10000 25000` to create and scan three synthetic libraries. Each contains small OBJ files with unique names and content. The script times and checks 100 queries per search mode and 100 overview snapshots. It reports scan time, SHA-256 reuse and the SQLite and WAL file sizes. Search sizes refer to the selected library. The overview reads all connected libraries in the database.

## Windows baseline and product milestone

Measured on Windows with Node.js 24.18.0 on November 28, 2026. Each latency pair is p50 and p95 in milliseconds. These measurements exercise the SQLite catalog and exclude Electron rendering time and real asset conversion.

- 1,000 assets. Initial scan 1.51 s, unchanged scan 0.17 s. Text search 0.31 and 0.40 ms. Smart search 0.21 and 0.27 ms.
- 10,000 assets. Initial scan 16.49 s, unchanged scan 1.97 s. Text search 1.83 and 2.53 ms. Smart search 1.13 and 1.38 ms.
- 25,000 assets. Initial scan 43.68 s, unchanged scan 5.23 s. Text search 5.39 and 7.22 ms. Smart search 2.49 and 9.53 ms.

All unchanged scans reused every SHA-256. The previous schema recorded 13.29 s for the initial 10,000-file scan and 1.39 s for the unchanged scan on the same fixture. The new schema adds derived profile and search writes to the initial scan. Repeat runs are needed to quantify filesystem variance and the effect on unchanged scans. The latency samples cover selective searches for one known file and leave broad catalog queries and real library conversions for separate measurements.

## Overview snapshot

A standalone `npm run benchmark -- 25000` run on Windows with Node.js 24.18.0 measured 8.38 ms p50 and 9.05 ms p95 for the overview. Each of 100 snapshots verified that the full count matched the one synthetic library. The initial scan took 35.72 s. The unchanged scan took 3.70 s and reused all 25,000 hashes. The timed snapshots used an empty job history and excluded HTTP and Electron rendering.

## Embedding comparison

The schema 20 vector store compared all 25,000 files in one synthetic library with 384-dimensional cached vectors. Twenty timed comparisons after five warmups took 152.27 ms at p50 and 268.00 ms at p95 on Windows. This measures SQLite reads and cosine ranking. Provider requests, lexical search and Electron rendering were outside the timed section.

## Visual comparison

The schema 21 similarity store searched an in-memory SQLite library with 25,000 synthetic texture descriptors of 576 bytes each. The initial query used asset ID order and reached 977.09 ms at p95. Reading the candidates in row order and loading file metadata for the ranked results brought the final run to 98.00 ms at p50 and 146.24 ms at p95. Each run timed 20 searches after five warmups with 24,999 candidates per search. Thumbnail generation and rendering the results are outside the measurement.

## Defold shortlist

`node scripts/benchmark-shortlist.mjs 25000 30` scans 25,000 synthetic assets and saves 320 local fixture visual reports. It times one catalog task and six report-backed tasks for a scoped Mobile Defold project. Each request checks six matches per task, their budget checks and report provenance. Latencies below are core calls on Windows with Node 24.18.0 after five warmups. They exclude HTTP, Electron rendering and report generation.

- Catalog-only p50 and p95 measured 5.01 and 5.55 ms before the change, and 4.52 and 5.30 ms afterward.
- Report-backed p50 and p95 measured 576.96 and 622.62 ms before the change, and 55.26 and 62.79 ms afterward. Thumbnail source lookups fell from 3,600 to 72 per request. Each selected report checks its indexed preview and original file; the request stops checking reports when the shortlist is full.
