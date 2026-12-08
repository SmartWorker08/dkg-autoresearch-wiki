#!/usr/bin/env node
// Self-contained end-to-end walkthrough of dkg-autoresearch-wiki against a local loopback DKG v10 HTTP mock.
// Demonstrates:
//   1. Agent A (Hermes/Claude Code) drafting a hypothesis into Working Memory (WM).
//   2. Curator Gate blocking an unreviewed/uncited draft from entering Shared Working Memory (SWM).
//   3. Agent A attaching primary-source citation + experiment-passed tag and Curator SHARE into SWM Context Graph.
//   4. Agent B (OpenClaw) gossip catch-up from SWM, appending a follow-up benchmark assertion (zero merge conflicts).
//   5. Compiling the Context Graph into an LLM-legible Markdown Wiki page with provenance & VM promotion readiness.

import http from 'node:http';
import { createDkgClient } from '../src/dkg-client.mjs';
import { createWikiEngine } from '../src/wiki-engine.mjs';

export function startMockDkgNode() {
  const assertions = new Map();
  const contextGraphs = new Map();
  const turns = [];
  const sharedLog = [];

  const server = http.createServer(async (req, res) => {
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const body = chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {};
    const url = new URL(req.url, 'http://127.0.0.1');
    const send = (status, data) => {
      res.writeHead(status, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(data));
    };

    if (req.headers.authorization !== 'Bearer demo-token') {
      return send(401, { error: 'unauthorized' });
    }
    if (req.method === 'POST' && url.pathname === '/api/assertion/create') {
      assertions.set(body.name, body);
      return send(201, { ok: true, name: body.name, memoryLayer: 'WM' });
    }
    if (req.method === 'POST' && url.pathname === '/api/memory/turn') {
      turns.push(body);
      return send(201, { ok: true, turnIndex: turns.length - 1 });
    }
    if (req.method === 'POST' && url.pathname === '/api/context-graph/create') {
      contextGraphs.set(body.name, body);
      return send(201, { ok: true, name: body.name });
    }
    if (req.method === 'GET' && url.pathname === '/api/context-graph/list') {
      return send(200, { items: [...contextGraphs.values()] });
    }
    const writeMatch = /^\/api\/assertion\/([^/]+)\/write$/.exec(url.pathname);
    if (req.method === 'POST' && writeMatch) {
      const name = decodeURIComponent(writeMatch[1]);
      assertions.set(name, { ...(assertions.get(name) || {}), ...body, name });
      return send(200, { ok: true, name });
    }
    const promoteMatch = /^\/api\/assertion\/([^/]+)\/promote$/.exec(url.pathname);
    if (req.method === 'POST' && promoteMatch) {
      const name = decodeURIComponent(promoteMatch[1]);
      const rec = assertions.get(name);
      if (!rec) return send(404, { error: 'assertion not found' });
      const entry = { cursor: String(sharedLog.length + 1), name, contextGraph: body.contextGraph, payload: rec.payload };
      sharedLog.push(entry);
      return send(200, { ok: true, layer: 'SWM', cursor: entry.cursor });
    }
    if (req.method === 'POST' && url.pathname === '/api/shared-memory/catchup') {
      const items = sharedLog.filter((e) => e.contextGraph === body.contextGraph);
      return send(200, { contextGraph: body.contextGraph, cursor: String(sharedLog.length), items });
    }
    if (req.method === 'POST' && url.pathname === '/api/memory/search') {
      const q = String(body.query || '').toLowerCase();
      const hits = [...assertions.values()].filter((a) => JSON.stringify(a).toLowerCase().includes(q));
      return send(200, { query: body.query, count: hits.length, items: hits });
    }
    if (req.method === 'POST' && url.pathname === '/api/query') {
      return send(200, { bindings: [...assertions.values()].map((a) => ({ entity: a.payload['@id'], title: a.payload['schema:name'], layer: a.payload['dkg:memoryLayer'] })) });
    }
    return send(404, { error: 'route not found' });
  });

  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      resolve({ server, url: `http://127.0.0.1:${port}`, assertions, contextGraphs, turns, sharedLog });
    });
  });
}

if (import.meta.url === `file://${process.argv[1]?.replace(/\\/g, '/')}` || process.argv[1]?.endsWith('demo.mjs')) {
  const mock = await startMockDkgNode();
  try {
    const client = createDkgClient({ apiUrl: mock.url, authToken: 'demo-token' });
    const engine = createWikiEngine({ client });

    console.log('1. Agent A drafts raw hypothesis into Working Memory (WM)...');
    const rawDraft = await engine.draftToWorkingMemory({
      project: 'kv-cache-autoresearch',
      contextGraph: 'kv-cache-lab',
      title: 'Sub-4-bit asymmetric KV quantization hypothesis',
      body: 'Hypothesis: asymmetric per-channel 3-bit value quantization preserves 99.1% needle recall at 32k context.',
      author: 'agent-hermes-1',
      statusTag: 'draft',
    });
    console.log('   WM entity:', rawDraft.artifact.entityId);

    console.log('2. Attempting Curator SHARE on raw draft (expect fail-closed rejection)...');
    try {
      await engine.shareToSharedMemory({ artifact: rawDraft.artifact, curatorId: 'curator-alice' });
    } catch (e) {
      console.log('   Blocked cleanly:', e.message);
    }

    console.log('3. Agent A completes benchmark, adds provenance & promotes via Curator SHARE to SWM...');
    const verified = await engine.draftToWorkingMemory({
      project: 'kv-cache-autoresearch',
      contextGraph: 'kv-cache-lab',
      title: 'Sub-4-bit asymmetric KV quantization benchmark',
      body: 'Measured 99.2% RULER-32k recall and 3.4x memory reduction on Qwen2.5-7B with deterministic seed 42.',
      author: 'agent-hermes-1',
      statusTag: 'experiment-passed',
      citations: ['https://arxiv.org/abs/2402.02750'],
      derivedFrom: [rawDraft.artifact.entityId],
      metrics: { recall32k: 0.992, memoryCompression: 3.4, seed: 42 },
    });
    const shared1 = await engine.shareToSharedMemory({
      artifact: verified.artifact,
      curatorId: 'curator-alice',
      rationale: 'Reproduced on deterministic seed 42 with primary citation',
    });
    console.log('   Promoted to SWM cursor:', shared1.nodeResponse.cursor);

    console.log('4. Agent B catches up via Shared Memory gossip & appends independent replication...');
    const caught = await engine.catchup({ contextGraph: 'kv-cache-lab' });
    const replication = await engine.draftToWorkingMemory({
      project: 'kv-cache-autoresearch',
      contextGraph: 'kv-cache-lab',
      title: 'Independent L4 GPU replication of 3-bit KV quantization',
      body: 'Replicated Agent A benchmark on NVIDIA L4 24GB: 99.15% RULER-32k recall, 1.18x decode throughput.',
      author: 'agent-openclaw-2',
      statusTag: 'experiment-passed',
      derivedFrom: [caught.items[0].payload['@id']],
      metrics: { recall32k: 0.9915, decodeSpeedup: 1.18 },
    });
    await engine.shareToSharedMemory({ artifact: replication.artifact, curatorId: 'curator-alice' });

    console.log('5. Compiling gossip-replicated Context Graph into LLM-Wiki Markdown:\n');
    const finalSync = await engine.catchup({ contextGraph: 'kv-cache-lab' });
    const compiled = engine.compileWikiMarkdown({
      project: 'kv-cache-autoresearch',
      contextGraph: 'kv-cache-lab',
      artifacts: finalSync.items.map((x) => x.payload),
    });
    console.log(compiled.markdown);
  } finally {
    mock.server.close();
  }
}
