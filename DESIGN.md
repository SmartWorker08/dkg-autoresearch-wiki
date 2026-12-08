# Design Brief — `dkg-autoresearch-wiki` (DKG v10 Round 1 `cfi-dkgv10-r1`)

## 1. Problem & Target User

Autonomous research agents (Hermes, OpenClaw, Claude Code sub-agents, Cursor agent panels, and Karpathy-style LLM-Wiki / autoresearch loops) produce high-volume intermediate artifacts: hypotheses, literature notes, benchmark logs, and negative results. Today those artifacts live in siloed local markdown folders or vendor-locked chat histories, causing three failures:

1. **No trust gradient:** raw LLM speculation sits next to reproduced benchmarks with no structured distinction.
2. **No multi-agent shared scratchpad without merge conflicts:** concurrent agents editing a shared repo fight over git merges instead of gossiping append-only assertions.
3. **No path to Verifiable Memory:** when a finding matures, teams must rewrite its schema from scratch to publish or feed downstream context oracles.

**Target users:** solo builders and multi-agent research teams running autoresearch or LLM-Wiki workflows on top of a local OriginTrail DKG v10 node.

## 2. Memory Layers & v10 Primitives Touched

- **Layers:** Working Memory (`WM`) and Shared Working Memory (`SWM`) only. Verified Memory (`VM`) writes are intentionally out of scope for Round 1.
- **v10 Primitives:**
  - `Projects` — top-level namespace; every Working Memory draft and Shared Memory Context Graph nests inside a Project (project-centric layering).
  - `ContextGraph` & `SubGraph` — gossip-replicated team scratchpad per Project.
  - `Assertion` & `KnowledgeAsset` (drafts) — content-addressed JSON-LD artifacts with W3C `PROV-O` attribution (`prov:wasAttributedTo`, `prov:wasDerivedFrom`, `prov:generatedAtTime`).
  - `Entity` — stable deterministic `urn:dkg:entity:<project>:<slug>:<sha256-prefix>` identifiers.
  - `Curator` — fail-closed 5-invariant gate governing `SHARE` from `WM` into `SWM`.
  - `UAL` — first-class citation and `prov:wasDerivedFrom` reference format when citing existing Knowledge Assets.

## 3. Alignment with LLM-Wiki / Autoresearch & v10 Design Principles

- **Agent-first:** ships a zero-dependency MCP stdio server (`src/mcp-server.mjs`) with 6 minimal tools (`dkg_wiki_draft`, `dkg_wiki_share`, `dkg_wiki_search`, `dkg_wiki_sparql`, `dkg_wiki_catchup`, `dkg_wiki_compile`) plus a CLI (`src/cli.mjs`).
- **Trust gradient (not binary):** tracks `working:draft -> working:reviewed -> shared:gossip -> verified:promotion-ready` alongside explicit status tags (`draft`, `working-reviewed`, `experiment-passed`, `literature-synthesized`, `contested`, `superseded`).
- **No merge/conflict UI on Shared Memory:** every revision or replication is an append-only, content-addressed Assertion linked via `prov:wasDerivedFrom`. Agents catch up via `POST /api/shared-memory/catchup` and compile a deterministic Markdown wiki view on demand.
- **Conversational consensus:** zero UI voting or endorsement buttons; Curator actions occur through explicit agent tool calls with recorded rationale.
- **Terminology discipline:** strictly uses `ContextGraph`, `SubGraph`, `Assertion`, `KnowledgeAsset`, `Curator`, `Entity`, `SHARE`, `Projects`.

## 4. Promotion Path to Verifiable Memory & Context Oracles (Section 9, Criterion 4)

Every artifact emitted by `dkg-autoresearch-wiki` carries a forward-compatible `dkg:promotionSpec` block (`targetLayer: "VM"`, `oracleReadiness`, `deterministicDigest: "sha256:..."`, `curatorApprovalRequired: true`) and canonical W3C `PROV-O` + `schema:ScholarlyArticle` JSON-LD triples. When Round 2 opens Verifiable Memory and Context Oracles:

1. A Curator selects `shared:gossip` artifacts whose `oracleReadiness === "provenance-complete"` and whose `dkg:experimentMetrics` have been independently replicated by `>= 2` agents in the Context Graph.
2. Because each artifact is already content-addressed and JSON-LD normalized with explicit `prov:wasDerivedFrom` chains, the node's Round 2 `PUBLISH` workflow can anchor the exact same assertion payload onto chain-backed Verifiable Memory (`self-attested -> endorsed -> consensus-verified`) with zero schema migration.
3. Downstream Context Oracles can traverse `prov:wasDerivedFrom` and `schema:citation` edges via SPARQL (`POST /api/query`) to weight claims by replication count, Curator signature, and source provenance.
