# Runnable Demo Walkthrough (`scripts/demo.mjs`)

This file captures the verbatim output of running `node --test` and `node scripts/demo.mjs` against an in-process loopback DKG v10 HTTP API mock (`127.0.0.1`), demonstrating:

1. **Working Memory (WM) Drafting:** Agent A (`agent-hermes-1`) drafts a raw hypothesis into private Working Memory (`POST /api/memory/turn` + `POST /api/assertion/create` + `POST /api/assertion/:name/write`).
2. **Fail-Closed Curator Gate Enforcement:** Attempting to promote the unverified `"draft"` artifact (lacking provenance) to Shared Working Memory (SWM) is rejected before any network mutation is sent.
3. **Provenance-Backed Promotion (`SHARE`):** After benchmark verification and attaching W3C `prov:wasDerivedFrom` / `schema:citation` links, Agent A promotes the artifact into the `kv-cache-lab` Context Graph (`POST /api/assertion/:name/promote`).
4. **Conflict-Free Multi-Agent SWM Gossip:** Agent B (`agent-openclaw-2`) catches up via `POST /api/shared-memory/catchup` and appends an independent L4 GPU replication Assertion without overwriting Agent A's claim.
5. **LLM-Wiki Compilation & Broken-Link Detection:** `compileWikiMarkdown()` compiles the replicated Assertions into a trust-labeled Markdown wiki and surfaces unresolved internal `urn:dkg:entity:*` references.

## Test Verification (`node --test`)

```text
✔ normalizeBaseUrl allows loopback http and remote https, refuses remote plaintext http (1.4645ms)
✔ buildWikiArtifact builds deterministic JSON-LD with PROV-O and blocks embedded secrets (2.522ms)
✔ evaluateCuratorShareGate fails closed on raw drafts or missing provenance (0.9185ms)
✔ end-to-end WM -> Curator Gate -> SWM gossip catchup -> Wiki compile against loopback DKG v10 mock (229.7172ms)
✔ MCP JSON-RPC 2.0 handler supports initialize, tools/list, and tools/call round-trip (11.8304ms)
ℹ tests 5
ℹ suites 0
ℹ pass 5
ℹ fail 0
ℹ duration_ms 380.3203
```

## Demo Execution (`node scripts/demo.mjs`)

```text
1. Agent A drafts raw hypothesis into Working Memory (WM)...
   WM entity: urn:dkg:entity:kv-cache-autoresearch:sub-4-bit-asymmetric-kv-quantization-hypothesis:9b6009750495
2. Attempting Curator SHARE on raw draft (expect fail-closed rejection)...
   Blocked cleanly: Curator Gate blocked SHARE: raw "draft" artifacts cannot be promoted directly to SWM; review or run verification first; at least one provenance reference (citation or derivedFrom UAL/URL/hash) is required for SHARE
3. Agent A completes benchmark, adds provenance & promotes via Curator SHARE to SWM...
   Promoted to SWM cursor: 1
4. Agent B catches up via Shared Memory gossip & appends independent replication...
5. Compiling gossip-replicated Context Graph into LLM-Wiki Markdown:

# LLM-Wiki: kv-cache-autoresearch

- **Context Graph:** `kv-cache-lab`
- **Artifacts:** 2 (gossip-replicated, conflict-free append-only Assertions)

## Sub-4-bit asymmetric KV quantization benchmark
> Layer: **SWM** | Trust: `shared:gossip` | Status: `experiment-passed` | Author: `agent-hermes-1` | Entity: `urn:dkg:entity:kv-cache-autoresearch:sub-4-bit-asymmetric-kv-quantization-benchmark:97ff05a16cd8`

Measured 99.2% RULER-32k recall and 3.4x memory reduction on Qwen2.5-7B with deterministic seed 42.

**Experiment Metrics:** `{"recall32k":0.992,"memoryCompression":3.4,"seed":42}`

**Provenance:** `urn:dkg:entity:kv-cache-autoresearch:sub-4-bit-asymmetric-kv-quantization-hypothesis:9b6009750495`, `https://arxiv.org/abs/2402.02750`

## Independent L4 GPU replication of 3-bit KV quantization
> Layer: **SWM** | Trust: `shared:gossip` | Status: `experiment-passed` | Author: `agent-openclaw-2` | Entity: `urn:dkg:entity:kv-cache-autoresearch:independent-l4-gpu-replication-of-3-bit-kv-quantization:c748c5903dac`

Replicated Agent A benchmark on NVIDIA L4 24GB: 99.15% RULER-32k recall, 1.18x decode throughput.

**Experiment Metrics:** `{"recall32k":0.9915,"decodeSpeedup":1.18}`

**Provenance:** `urn:dkg:entity:kv-cache-autoresearch:sub-4-bit-asymmetric-kv-quantization-benchmark:97ff05a16cd8`

## Unresolved Internal References
- `urn:dkg:entity:kv-cache-autoresearch:sub-4-bit-asymmetric-kv-quantization-benchmark:97ff05a16cd8` references missing entity `urn:dkg:entity:kv-cache-autoresearch:sub-4-bit-asymmetric-kv-quantization-hypothesis:9b6009750495`
```

## Reproducing Locally

```bash
git clone https://github.com/SmartWorker08/dkg-autoresearch-wiki.git
cd dkg-autoresearch-wiki
node --test
node scripts/demo.mjs
```
