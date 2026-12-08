// Agent-first LLM-Wiki & Autoresearch memory engine for OriginTrail DKG v10 (WM & SWM).
// Enforces v10 design principles:
//   - Project-centric layering: Projects -> Working Memory (WM) -> Shared Working Memory (SWM) -> VM promotion manifest
//   - Trust gradient (never binary): draft -> working-reviewed -> shared-gossip -> vm-candidate
//   - Conflict-free gossip scratchpad: append-only content-addressed Assertions with prov:wasDerivedFrom links
//   - Fail-closed Curator Gate on SHARE (blocks missing provenance, invalid tags, empty contextGraph, or leaked secrets)

import { createHash } from 'node:crypto';

export const ALLOWED_STATUS_TAGS = Object.freeze([
  'draft',
  'working-reviewed',
  'experiment-passed',
  'literature-synthesized',
  'contested',
  'superseded',
]);

export const TRUST_GRADIENT = Object.freeze({
  WM_DRAFT: 'working:draft',
  WM_REVIEWED: 'working:reviewed',
  SWM_SHARED: 'shared:gossip',
  VM_CANDIDATE: 'verified:promotion-ready',
});

const SECRET_PATTERNS = [
  /ghp_[A-Za-z0-9]{20,}/,
  /github_pat_[A-Za-z0-9_]{20,}/,
  /sk-[A-Za-z0-9_-]{20,}/,
  /Bearer\s+[A-Za-z0-9._-]{24,}/i,
  /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/,
];

export function slugify(text) {
  const s = String(text || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
  if (!s) throw new Error('identifier cannot be empty after normalization');
  return s;
}

export function digestArtifact(obj) {
  const canonical = JSON.stringify(obj, Object.keys(obj).sort());
  return createHash('sha256').update(canonical).digest('hex');
}

export function scanForSecrets(text) {
  const str = String(text || '');
  for (const re of SECRET_PATTERNS) {
    if (re.test(str)) return `potential secret material detected matching ${re.source}`;
  }
  return null;
}

// Build a v10-faithful JSON-LD Knowledge Asset draft with W3C PROV-O provenance and forward-compatible
// Verifiable Memory / Context Oracle promotion metadata.
export function buildWikiArtifact({
  project,
  contextGraph,
  subGraph = 'main',
  slug,
  title,
  kind = 'research-note',
  body,
  author,
  agentId = 'dkg-autoresearch-wiki',
  statusTag = 'draft',
  citations = [],
  derivedFrom = [],
  metrics = null,
  createdAt = new Date().toISOString(),
}) {
  if (!project || !String(project).trim()) throw new Error('project is required (project-centric layering)');
  if (!title || !String(title).trim()) throw new Error('title is required');
  if (!body || !String(body).trim()) throw new Error('body is required');
  if (!author || !String(author).trim()) throw new Error('author is required');
  if (!ALLOWED_STATUS_TAGS.includes(statusTag)) {
    throw new Error(`statusTag must be one of ${ALLOWED_STATUS_TAGS.join(', ')} (got "${statusTag}")`);
  }

  const secretHit = scanForSecrets(`${title}\n${body}`);
  if (secretHit) throw new Error(`Refused draft: ${secretHit}`);

  const projSlug = slugify(project);
  const cgSlug = contextGraph ? slugify(contextGraph) : `${projSlug}-shared`;
  const artSlug = slug ? slugify(slug) : slugify(title);
  const contentHash = digestArtifact({ project: projSlug, title, kind, body, citations, derivedFrom, metrics });
  const assertionName = `${projSlug}__${artSlug}__${contentHash.slice(0, 12)}`;
  const entityId = `urn:dkg:entity:${projSlug}:${artSlug}:${contentHash.slice(0, 12)}`;

  const jsonLd = {
    '@context': {
      schema: 'https://schema.org/',
      prov: 'http://www.w3.org/ns/prov#',
      dkg: 'https://origintrail.io/ns/dkg/v10#',
    },
    '@id': entityId,
    '@type': ['schema:ScholarlyArticle', 'dkg:KnowledgeAssetDraft', 'prov:Entity'],
    'schema:name': title,
    'schema:articleBody': body,
    'dkg:project': projSlug,
    'dkg:contextGraph': cgSlug,
    'dkg:subGraph': slugify(subGraph),
    'dkg:artifactKind': kind,
    'dkg:memoryLayer': 'WM',
    'dkg:trustState': statusTag === 'draft' ? TRUST_GRADIENT.WM_DRAFT : TRUST_GRADIENT.WM_REVIEWED,
    'dkg:statusTag': statusTag,
    'dkg:contentSha256': contentHash,
    'prov:wasAttributedTo': {
      '@type': 'prov:Agent',
      'schema:identifier': author,
      'dkg:agentRuntime': agentId,
    },
    'prov:generatedAtTime': createdAt,
    'prov:wasDerivedFrom': derivedFrom.map((ref) => ({ '@id': String(ref) })),
    'schema:citation': citations.map((c) => ({ '@id': String(c) })),
    ...(metrics ? { 'dkg:experimentMetrics': metrics } : {}),
    // Forward-compatibility block for Round 2 Verifiable Memory & Context Oracles
    'dkg:promotionSpec': {
      targetLayer: 'VM',
      oracleReadiness: citations.length > 0 || derivedFrom.length > 0 ? 'provenance-complete' : 'needs-citations',
      deterministicDigest: `sha256:${contentHash}`,
      curatorApprovalRequired: true,
    },
  };

  return {
    assertionName,
    entityId,
    contentHash,
    project: projSlug,
    contextGraph: cgSlug,
    subGraph: slugify(subGraph),
    jsonLd,
  };
}

// Fail-closed 5-invariant Curator Gate required before promoting a Working Memory draft to Shared Memory (SHARE).
export function evaluateCuratorShareGate(artifact) {
  const failures = [];
  if (!artifact || !artifact.jsonLd) return { ok: false, failures: ['artifact payload missing'] };
  const doc = artifact.jsonLd;

  if (!doc['dkg:project'] || !doc['dkg:contextGraph']) {
    failures.push('project and contextGraph are required before SHARE');
  }
  const authorId = doc['prov:wasAttributedTo'] && doc['prov:wasAttributedTo']['schema:identifier'];
  if (!authorId || !String(authorId).trim()) {
    failures.push('missing prov:wasAttributedTo author identifier');
  }
  if (doc['dkg:statusTag'] === 'draft') {
    failures.push('raw "draft" artifacts cannot be promoted directly to SWM; review or run verification first');
  }
  const sources = [...(doc['prov:wasDerivedFrom'] || []), ...(doc['schema:citation'] || [])];
  if (sources.length === 0) {
    failures.push('at least one provenance reference (citation or derivedFrom UAL/URL/hash) is required for SHARE');
  }
  const secretHit = scanForSecrets(JSON.stringify(doc));
  if (secretHit) {
    failures.push(`security gate blocked SHARE: ${secretHit}`);
  }

  return { ok: failures.length === 0, failures };
}

export function createWikiEngine({ client, now = () => new Date().toISOString() }) {
  async function draftToWorkingMemory(input, { dryRun = false } = {}) {
    const artifact = buildWikiArtifact({ ...input, createdAt: input.createdAt || now() });
    if (dryRun) return { dryRun: true, layer: 'WM', artifact };

    const created = await client.createAssertion({
      name: artifact.assertionName,
      project: artifact.project,
      contextGraph: artifact.contextGraph,
      memoryLayer: 'WM',
      payload: artifact.jsonLd,
    });
    await client.depositTurn({
      project: artifact.project,
      memoryLayer: 'WM',
      role: 'agent',
      assertionName: artifact.assertionName,
      entityId: artifact.entityId,
      summary: `[${artifact.jsonLd['dkg:statusTag']}] ${artifact.jsonLd['schema:name']}`,
      contentSha256: artifact.contentHash,
    });
    return { dryRun: false, layer: 'WM', artifact, nodeResponse: created };
  }

  async function shareToSharedMemory({ artifact, curatorId, rationale = '' }, { dryRun = false } = {}) {
    if (!curatorId || !String(curatorId).trim()) {
      throw new Error('curatorId is required for Curator-authority SHARE operation');
    }
    const gate = evaluateCuratorShareGate(artifact);
    if (!gate.ok) {
      const err = new Error(`Curator Gate blocked SHARE: ${gate.failures.join('; ')}`);
      err.gateFailures = gate.failures;
      throw err;
    }

    const promotedDoc = {
      ...artifact.jsonLd,
      'dkg:memoryLayer': 'SWM',
      'dkg:trustState': TRUST_GRADIENT.SWM_SHARED,
      'dkg:sharedByCurator': curatorId,
      'dkg:shareRationale': rationale || 'Curator gate passed (provenance + status verified)',
      'dkg:sharedAt': now(),
    };

    if (dryRun) return { dryRun: true, layer: 'SWM', gate, promotedDoc };

    // Ensure project Context Graph exists before promoting into Shared Memory
    await client.createContextGraph({
      name: artifact.contextGraph,
      project: artifact.project,
      description: `Shared Working Memory Context Graph for project ${artifact.project}`,
    }).catch(() => null);

    await client.writeAssertion(artifact.assertionName, {
      memoryLayer: 'WM',
      payload: promotedDoc,
    });
    const promoted = await client.shareAssertion(artifact.assertionName, {
      targetLayer: 'SWM',
      contextGraph: artifact.contextGraph,
      subGraph: artifact.subGraph,
      curator: curatorId,
      rationale: promotedDoc['dkg:shareRationale'],
    });
    return { dryRun: false, layer: 'SWM', gate, promotedDoc, nodeResponse: promoted };
  }

  async function catchup({ contextGraph, sinceCursor = null }) {
    return client.catchupSharedMemory({ contextGraph: slugify(contextGraph), sinceCursor });
  }

  async function search({ query, scope = 'wm+swm', contextGraph = null, limit = 10 }) {
    return client.searchMemory({
      query,
      scope,
      ...(contextGraph ? { contextGraph: slugify(contextGraph) } : {}),
      limit,
    });
  }

  async function sparql({ query, scope = 'wm+swm' }) {
    // Round 1 read-only safety: reject SPARQL update verbs (INSERT/DELETE/DROP/CLEAR/LOAD)
    if (/\b(INSERT|DELETE|DROP|CLEAR|LOAD|CREATE|COPY|MOVE|ADD)\b/i.test(String(query || ''))) {
      throw new Error('SPARQL update statements are disallowed; use structured WM/SWM write endpoints');
    }
    return client.sparqlQuery(query, scope);
  }

  // Compile a Project's Working + Shared Memory artifacts into an LLM-legible Markdown wiki page
  // with provenance citations, trust-gradient markers, and unresolved reference checks.
  function compileWikiMarkdown({ project, contextGraph, artifacts = [] }) {
    const knownIds = new Set(artifacts.map((a) => a['@id']));
    const sorted = artifacts.slice().sort((a, b) =>
      String(a['prov:generatedAtTime'] || '').localeCompare(String(b['prov:generatedAtTime'] || '')),
    );
    const lines = [
      `# LLM-Wiki: ${project}`,
      '',
      `- **Context Graph:** \`${contextGraph}\``,
      `- **Artifacts:** ${sorted.length} (gossip-replicated, conflict-free append-only Assertions)`,
      '',
    ];

    const unresolved = [];
    for (const a of sorted) {
      const layer = a['dkg:memoryLayer'] || 'WM';
      const trust = a['dkg:trustState'] || TRUST_GRADIENT.WM_DRAFT;
      const status = a['dkg:statusTag'] || 'draft';
      const author = a['prov:wasAttributedTo']?.['schema:identifier'] || 'unknown';
      const cites = (a['schema:citation'] || []).map((c) => c['@id']);
      const derived = (a['prov:wasDerivedFrom'] || []).map((d) => d['@id']);

      for (const d of derived) {
        if (d.startsWith('urn:dkg:entity:') && !knownIds.has(d)) unresolved.push({ from: a['@id'], missing: d });
      }

      lines.push(`## ${a['schema:name']}`);
      lines.push(`> Layer: **${layer}** | Trust: \`${trust}\` | Status: \`${status}\` | Author: \`${author}\` | Entity: \`${a['@id']}\``);
      lines.push('');
      lines.push(a['schema:articleBody'] || '');
      if (a['dkg:experimentMetrics']) {
        lines.push('');
        lines.push(`**Experiment Metrics:** \`${JSON.stringify(a['dkg:experimentMetrics'])}\``);
      }
      if (cites.length || derived.length) {
        lines.push('');
        lines.push(`**Provenance:** ${[...derived, ...cites].map((x) => `\`${x}\``).join(', ')}`);
      }
      lines.push('');
    }

    if (unresolved.length) {
      lines.push('## Unresolved Internal References');
      for (const u of unresolved) lines.push(`- \`${u.from}\` references missing entity \`${u.missing}\``);
      lines.push('');
    }

    return { markdown: lines.join('\n'), count: sorted.length, unresolved };
  }

  return { draftToWorkingMemory, shareToSharedMemory, catchup, search, sparql, compileWikiMarkdown };
}
