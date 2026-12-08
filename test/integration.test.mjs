import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeBaseUrl, createDkgClient } from '../src/dkg-client.mjs';
import { buildWikiArtifact, evaluateCuratorShareGate, createWikiEngine } from '../src/wiki-engine.mjs';
import { createMcpHandler } from '../src/mcp-server.mjs';
import { startMockDkgNode } from '../scripts/demo.mjs';

test('normalizeBaseUrl allows loopback http and remote https, refuses remote plaintext http', () => {
  assert.equal(normalizeBaseUrl('http://127.0.0.1:9200/'), 'http://127.0.0.1:9200');
  assert.equal(normalizeBaseUrl('https://dkg.example.org/'), 'https://dkg.example.org');
  assert.throws(() => normalizeBaseUrl('http://dkg.example.org:9200'), /plaintext http/);
  assert.throws(() => normalizeBaseUrl('ftp://127.0.0.1'), /must use http or https/);
});

test('buildWikiArtifact builds deterministic JSON-LD with PROV-O and blocks embedded secrets', () => {
  const a1 = buildWikiArtifact({
    project: 'Alpha Research',
    title: 'Sparse Attention Note',
    body: 'Observed 2x speedup at 64k context.',
    author: 'agent-1',
    statusTag: 'working-reviewed',
    citations: ['https://arxiv.org/abs/2401.00001'],
    createdAt: '2026-12-08T00:00:00Z',
  });
  const a2 = buildWikiArtifact({
    project: 'Alpha Research',
    title: 'Sparse Attention Note',
    body: 'Observed 2x speedup at 64k context.',
    author: 'agent-1',
    statusTag: 'working-reviewed',
    citations: ['https://arxiv.org/abs/2401.00001'],
    createdAt: '2026-12-08T00:00:00Z',
  });
  assert.equal(a1.contentHash, a2.contentHash);
  assert.equal(a1.project, 'alpha-research');
  assert.equal(a1.jsonLd['dkg:memoryLayer'], 'WM');
  assert.equal(a1.jsonLd['dkg:promotionSpec'].oracleReadiness, 'provenance-complete');

  assert.throws(() => buildWikiArtifact({
    project: 'Alpha',
    title: 'Leaky note',
    body: 'token is ghp_1234567890abcdefghijklmno',
    author: 'agent-1',
  }), /secret material/);
});

test('evaluateCuratorShareGate fails closed on raw drafts or missing provenance', () => {
  const raw = buildWikiArtifact({
    project: 'p1',
    title: 'Raw idea',
    body: 'Unverified note',
    author: 'agent-1',
    statusTag: 'draft',
  });
  const res1 = evaluateCuratorShareGate(raw);
  assert.equal(res1.ok, false);
  assert.ok(res1.failures.length >= 2);

  const ready = buildWikiArtifact({
    project: 'p1',
    title: 'Verified finding',
    body: 'Reproduced with deterministic seed',
    author: 'agent-1',
    statusTag: 'experiment-passed',
    citations: ['https://arxiv.org/abs/2402.02750'],
  });
  const res2 = evaluateCuratorShareGate(ready);
  assert.equal(res2.ok, true);
  assert.equal(res2.failures.length, 0);
});

test('end-to-end WM -> Curator Gate -> SWM gossip catchup -> Wiki compile against loopback DKG v10 mock', async () => {
  const mock = await startMockDkgNode();
  try {
    const client = createDkgClient({ apiUrl: mock.url, authToken: 'demo-token' });
    const engine = createWikiEngine({ client });

    // Unauthorized token fails closed
    const badClient = createDkgClient({ apiUrl: mock.url, authToken: 'wrong' });
    const badEngine = createWikiEngine({ client: badClient });
    await assert.rejects(() => badEngine.search({ query: 'test' }), /401/);

    // Dry-run writes nothing to node
    const dry = await engine.draftToWorkingMemory({
      project: 'wiki-lab',
      title: 'Dry note',
      body: 'No write',
      author: 'agent-1',
    }, { dryRun: true });
    assert.equal(dry.dryRun, true);
    assert.equal(mock.assertions.size, 0);

    // Live WM draft + SWM share
    const d1 = await engine.draftToWorkingMemory({
      project: 'wiki-lab',
      contextGraph: 'wiki-cg',
      title: 'Initial hypothesis',
      body: 'Structured RDF provenance reduces hallucinated citations.',
      author: 'agent-a',
      statusTag: 'literature-synthesized',
      citations: ['https://gist.github.com/karpathy/442a6bf555914893e9891c11519de94f'],
    });
    assert.equal(mock.assertions.size, 1);
    assert.equal(mock.turns.length, 1);

    await assert.rejects(
      () => engine.shareToSharedMemory({ artifact: d1.artifact, curatorId: '' }),
      /curatorId is required/,
    );

    const shared = await engine.shareToSharedMemory({
      artifact: d1.artifact,
      curatorId: 'curator-1',
      rationale: 'Primary source verified',
    });
    assert.equal(shared.layer, 'SWM');
    assert.equal(mock.sharedLog.length, 1);

    // Agent B catches up and appends derived experiment
    const catchup = await engine.catchup({ contextGraph: 'wiki-cg' });
    assert.equal(catchup.items.length, 1);

    const d2 = await engine.draftToWorkingMemory({
      project: 'wiki-lab',
      contextGraph: 'wiki-cg',
      title: 'Replication run',
      body: 'Zero unresolved references across 20 test queries.',
      author: 'agent-b',
      statusTag: 'experiment-passed',
      derivedFrom: [catchup.items[0].payload['@id']],
      metrics: { citationPrecision: 1.0 },
    });
    await engine.shareToSharedMemory({ artifact: d2.artifact, curatorId: 'curator-1' });

    // Search + read-only SPARQL + SPARQL update guard
    const found = await engine.search({ query: 'provenance' });
    assert.ok(found.count >= 1);

    const sp = await engine.sparql({ query: 'SELECT ?entity ?title WHERE { ?entity <https://schema.org/name> ?title }' });
    assert.equal(sp.bindings.length, 2);

    await assert.rejects(
      () => engine.sparql({ query: 'DELETE WHERE { ?s ?p ?o }' }),
      /disallowed/,
    );

    // Compile Markdown wiki page
    const finalSync = await engine.catchup({ contextGraph: 'wiki-cg' });
    const compiled = engine.compileWikiMarkdown({
      project: 'wiki-lab',
      contextGraph: 'wiki-cg',
      artifacts: finalSync.items.map((x) => x.payload),
    });
    assert.equal(compiled.count, 2);
    assert.equal(compiled.unresolved.length, 0);
    assert.match(compiled.markdown, /# LLM-Wiki: wiki-lab/);
    assert.match(compiled.markdown, /shared:gossip/);
  } finally {
    mock.server.close();
  }
});

test('MCP JSON-RPC 2.0 handler supports initialize, tools/list, and tools/call round-trip', async () => {
  const mock = await startMockDkgNode();
  try {
    const client = createDkgClient({ apiUrl: mock.url, authToken: 'demo-token' });
    const engine = createWikiEngine({ client });
    const handle = createMcpHandler({ engine });

    const init = await handle({ jsonrpc: '2.0', id: 1, method: 'initialize', params: {} });
    assert.equal(init.result.serverInfo.name, 'dkg-autoresearch-wiki');

    const list = await handle({ jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} });
    assert.equal(list.result.tools.length, 6);

    const call = await handle({
      jsonrpc: '2.0',
      id: 3,
      method: 'tools/call',
      params: {
        name: 'dkg_wiki_draft',
        arguments: {
          project: 'mcp-proj',
          title: 'MCP drafted artifact',
          body: 'Deposited over stdio MCP',
          author: 'claude-code',
          statusTag: 'working-reviewed',
          citations: ['https://origintrail.io'],
        },
      },
    });
    const parsed = JSON.parse(call.result.content[0].text);
    assert.equal(parsed.layer, 'WM');
    assert.equal(mock.assertions.size, 1);
  } finally {
    mock.server.close();
  }
});
