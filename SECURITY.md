# Security Notes — `dkg-autoresearch-wiki`

## Zero Dependencies & Execution Hygiene

- **Zero external runtime dependencies:** built exclusively on Node.js >= 22 standard library (`node:crypto`, `node:http`, `node:readline`, `fetch`). `npm audit --production` is clean with zero third-party packages.
- **No dynamic code execution:** zero `eval`, `new Function`, or remote module loading.
- **No install hooks:** `package.json` defines no `preinstall`, `install`, or `postinstall` scripts.

## Network Egress & Credential Handling

- **Zero third-party network egress (`networkEgress: []`):** talks solely to the operator's configured `DKG_API_URL` (default `http://127.0.0.1:9200`).
- **Transport enforcement:** `normalizeBaseUrl()` refuses plaintext `http://` for any non-loopback hostname so `DKG_AUTH_TOKEN` is never sent unencrypted over a network.
- **No third-party credentials:** requires only the DKG node's `DKG_AUTH_TOKEN` supplied via environment variable (never persisted to disk or logged).
- **Secret exfiltration guard:** `scanForSecrets()` inspects every draft title, body, and serialized JSON-LD document before `WM` write and again inside the Curator Gate before `SHARE`, blocking accidental leakage of GitHub PATs, API keys, Bearer tokens, or PEM private keys into Shared Memory.

## Curator Authority & Write Scope (Round 1)

- **Working Memory writes:** `POST /api/assertion/create`, `POST /api/assertion/{name}/write`, `POST /api/memory/turn`.
- **Shared Memory writes (Curator-gated):** `POST /api/context-graph/create`, `POST /api/sub-graph/create`, `POST /api/assertion/{name}/promote`, `POST /api/shared-memory/catchup`.
- **Verified Memory writes:** NONE. Does not invoke `/api/publish`, `/api/endorse`, `/api/verify`, or `/api/update`.
- **Read-only SPARQL guard:** `sparql()` rejects SPARQL update verbs (`INSERT`, `DELETE`, `DROP`, `CLEAR`, `LOAD`, `CREATE`, `COPY`, `MOVE`, `ADD`).
- **Fail-closed Curator Gate (`evaluateCuratorShareGate`):** requires non-empty `curatorId`, `project`, `contextGraph`, `prov:wasAttributedTo`, non-`draft` reviewed/verified status tag, at least one provenance citation or `prov:wasDerivedFrom` link, and clean secret scan before invoking `SHARE`.
