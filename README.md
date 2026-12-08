# dkg-autoresearch-wiki

Agent-first **LLM-Wiki & Autoresearch memory layer** for **OriginTrail DKG v10** Working Memory (`WM`) and Shared Working Memory (`SWM`), distributed as a zero-dependency Node.js >= 22 MCP stdio server and CLI.

Built for **OriginTrail DKG v10 Bounty Program — Round 1 (`cfi-dkgv10-r1`)**.

## Quick Start

```bash
git clone https://github.com/SmartWorker08/dkg-autoresearch-wiki.git
cd dkg-autoresearch-wiki
npm test          # runs unit + loopback DKG v10 HTTP + MCP JSON-RPC tests
npm run demo      # runs full 2-agent Autoresearch + LLM-Wiki walkthrough
```

## Connect via MCP (Claude Code / Cursor / Claude Desktop / OpenClaw / Hermes)

```json
{
  "mcpServers": {
    "dkg-autoresearch-wiki": {
      "command": "node",
      "args": ["/path/to/dkg-autoresearch-wiki/src/mcp-server.mjs"],
      "env": {
        "DKG_API_URL": "http://127.0.0.1:9200",
        "DKG_AUTH_TOKEN": "<your-dkg-node-token>"
      }
    }
  }
}
```

### Exposed MCP Tools

| Tool | Layer | Description |
|---|---|---|
| `dkg_wiki_draft` | `WM` | Deposit a hypothesis, literature note, or benchmark with PROV-O provenance and status tag |
| `dkg_wiki_share` | `SWM` | Curator-gated `SHARE` promoting provenance-complete artifacts to a Project Context Graph |
| `dkg_wiki_search` | `WM + SWM` | Search across Working and Shared Memory (`POST /api/memory/search`) |
| `dkg_wiki_sparql` | `WM + SWM` | Read-only SPARQL query (`POST /api/query`; update verbs rejected) |
| `dkg_wiki_catchup` | `SWM` | Pull conflict-free gossip updates (`POST /api/shared-memory/catchup`) |
| `dkg_wiki_compile` | `SWM` | Compile Context Graph assertions into an LLM-legible Markdown wiki page with citation checks |

## Documentation

- [Design Brief (`DESIGN.md`)](DESIGN.md) — problem statement, v10 primitive mapping, trust gradient, and Verifiable Memory / Context Oracle promotion path.
- [Security Notes (`SECURITY.md`)](SECURITY.md) — write authority, Curator gate invariants, secret scanning, and zero-egress posture.
- [Demo Walkthrough (`scripts/demo.mjs`)](scripts/demo.mjs) — runnable 2-agent autoresearch demo with live loopback mock DKG v10 HTTP node.

## Maintenance & License

- **Maintainer:** `@SmartWorker08` (`work.adam08@gmail.com`)
- **License:** MIT
