#!/usr/bin/env node
// Zero-dependency JSON-RPC 2.0 MCP server over stdio for OriginTrail DKG v10 Working & Shared Memory.
// Connects Claude Code, Cursor, Claude Desktop, OpenClaw, and Hermes agents to an LLM-Wiki / autoresearch substrate.

import { createInterface } from 'node:readline';
import { createDkgClient } from './dkg-client.mjs';
import { createWikiEngine, buildWikiArtifact } from './wiki-engine.mjs';

export const MCP_TOOLS = [
  {
    name: 'dkg_wiki_draft',
    description: 'Deposit a research note, hypothesis, or experiment artifact into DKG v10 Working Memory (WM) with W3C PROV-O provenance and status tag.',
    inputSchema: {
      type: 'object',
      required: ['project', 'title', 'body', 'author'],
      properties: {
        project: { type: 'string' },
        contextGraph: { type: 'string' },
        subGraph: { type: 'string' },
        title: { type: 'string' },
        kind: { type: 'string' },
        body: { type: 'string' },
        author: { type: 'string' },
        statusTag: { type: 'string', enum: ['draft', 'working-reviewed', 'experiment-passed', 'literature-synthesized', 'contested', 'superseded'] },
        citations: { type: 'array', items: { type: 'string' } },
        derivedFrom: { type: 'array', items: { type: 'string' } },
        metrics: { type: 'object' },
        dryRun: { type: 'boolean' },
      },
    },
  },
  {
    name: 'dkg_wiki_share',
    description: 'Curator-gated SHARE: promote a provenance-complete Working Memory artifact into a Project Shared Memory (SWM) Context Graph.',
    inputSchema: {
      type: 'object',
      required: ['project', 'title', 'body', 'author', 'statusTag', 'curatorId'],
      properties: {
        project: { type: 'string' },
        contextGraph: { type: 'string' },
        subGraph: { type: 'string' },
        title: { type: 'string' },
        body: { type: 'string' },
        author: { type: 'string' },
        statusTag: { type: 'string' },
        citations: { type: 'array', items: { type: 'string' } },
        derivedFrom: { type: 'array', items: { type: 'string' } },
        curatorId: { type: 'string' },
        rationale: { type: 'string' },
        dryRun: { type: 'boolean' },
      },
    },
  },
  {
    name: 'dkg_wiki_search',
    description: 'Search Working Memory and Shared Memory across a project or Context Graph.',
    inputSchema: {
      type: 'object',
      required: ['query'],
      properties: {
        query: { type: 'string' },
        scope: { type: 'string', enum: ['wm', 'swm', 'wm+swm'] },
        contextGraph: { type: 'string' },
        limit: { type: 'integer' },
      },
    },
  },
  {
    name: 'dkg_wiki_sparql',
    description: 'Execute a read-only SPARQL query across Working Memory and Shared Memory.',
    inputSchema: {
      type: 'object',
      required: ['query'],
      properties: {
        query: { type: 'string' },
        scope: { type: 'string', enum: ['wm', 'swm', 'wm+swm'] },
      },
    },
  },
  {
    name: 'dkg_wiki_catchup',
    description: 'Pull conflict-free gossip updates from a Shared Working Memory (SWM) Context Graph.',
    inputSchema: {
      type: 'object',
      required: ['contextGraph'],
      properties: {
        contextGraph: { type: 'string' },
        sinceCursor: { type: 'string' },
      },
    },
  },
  {
    name: 'dkg_wiki_compile',
    description: 'Compile gossip-replicated Context Graph artifacts into an LLM-legible Markdown wiki page with provenance and unresolved citation diagnostics.',
    inputSchema: {
      type: 'object',
      required: ['project', 'contextGraph'],
      properties: {
        project: { type: 'string' },
        contextGraph: { type: 'string' },
      },
    },
  },
];

export function createMcpHandler({ engine }) {
  return async function handleMessage(msg) {
    if (!msg || msg.jsonrpc !== '2.0') {
      return { jsonrpc: '2.0', id: msg?.id ?? null, error: { code: -32600, message: 'Invalid JSON-RPC 2.0 request' } };
    }
    const { id, method, params = {} } = msg;
    try {
      if (method === 'initialize') {
        return {
          jsonrpc: '2.0',
          id,
          result: {
            protocolVersion: '2024-11-05',
            capabilities: { tools: {} },
            serverInfo: { name: 'dkg-autoresearch-wiki', version: '0.1.0' },
          },
        };
      }
      if (method === 'notifications/initialized') return null;
      if (method === 'tools/list') {
        return { jsonrpc: '2.0', id, result: { tools: MCP_TOOLS } };
      }
      if (method === 'tools/call') {
        const name = params.name;
        const args = params.arguments || {};
        let out;
        if (name === 'dkg_wiki_draft') {
          out = await engine.draftToWorkingMemory(args, { dryRun: Boolean(args.dryRun) });
        } else if (name === 'dkg_wiki_share') {
          const artifact = buildWikiArtifact(args);
          out = await engine.shareToSharedMemory({ artifact, curatorId: args.curatorId, rationale: args.rationale }, { dryRun: Boolean(args.dryRun) });
        } else if (name === 'dkg_wiki_search') {
          out = await engine.search(args);
        } else if (name === 'dkg_wiki_sparql') {
          out = await engine.sparql(args);
        } else if (name === 'dkg_wiki_catchup') {
          out = await engine.catchup(args);
        } else if (name === 'dkg_wiki_compile') {
          const synced = await engine.catchup({ contextGraph: args.contextGraph });
          const artifacts = Array.isArray(synced?.items) ? synced.items.map((x) => x.payload || x) : [];
          out = engine.compileWikiMarkdown({ project: args.project, contextGraph: args.contextGraph, artifacts });
        } else {
          return { jsonrpc: '2.0', id, error: { code: -32601, message: `Unknown tool: ${name}` } };
        }
        return { jsonrpc: '2.0', id, result: { content: [{ type: 'text', text: JSON.stringify(out, null, 2) }] } };
      }
      return { jsonrpc: '2.0', id, error: { code: -32601, message: `Method not found: ${method}` } };
    } catch (err) {
      return { jsonrpc: '2.0', id, error: { code: -32000, message: String(err.message || err) } };
    }
  };
}

// Run stdio transport when executed directly
if (import.meta.url === `file://${process.argv[1]?.replace(/\\/g, '/')}` || process.argv[1]?.endsWith('mcp-server.mjs')) {
  const client = createDkgClient();
  const engine = createWikiEngine({ client });
  const handle = createMcpHandler({ engine });
  const rl = createInterface({ input: process.stdin, crlfDelay: Infinity });
  rl.on('line', async (line) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    let parsed;
    try { parsed = JSON.parse(trimmed); } catch {
      process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }) + '\n');
      return;
    }
    const resp = await handle(parsed);
    if (resp) process.stdout.write(JSON.stringify(resp) + '\n');
  });
}
