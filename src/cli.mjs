#!/usr/bin/env node
// CLI for dkg-autoresearch-wiki (OriginTrail DKG v10 Working Memory & Shared Memory).
// Usage:
//   node src/cli.mjs draft --project <p> --title <t> --body <b> --author <a> [--status <tag>] [--cite <url>] [--dry-run]
//   node src/cli.mjs search --query <q> [--scope wm+swm] [--context-graph <cg>]
//   node src/cli.mjs catchup --context-graph <cg>
//   node src/cli.mjs compile --project <p> --context-graph <cg>

import { createDkgClient } from './dkg-client.mjs';
import { createWikiEngine } from './wiki-engine.mjs';

function parseArgs(argv) {
  const cmd = argv[0] || 'help';
  const flags = { cite: [], derived: [] };
  for (let i = 1; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--dry-run') { flags.dryRun = true; continue; }
    if (a.startsWith('--')) {
      const k = a.slice(2);
      const v = argv[++i];
      if (k === 'cite') flags.cite.push(v);
      else if (k === 'derived') flags.derived.push(v);
      else flags[k] = v;
    }
  }
  return { cmd, flags };
}

const { cmd, flags } = parseArgs(process.argv.slice(2));
if (cmd === 'help' || cmd === '--help' || cmd === '-h') {
  console.log('dkg-autoresearch-wiki CLI: draft | search | catchup | compile');
  process.exit(0);
}

const client = createDkgClient();
const engine = createWikiEngine({ client });

if (cmd === 'draft') {
  const res = await engine.draftToWorkingMemory({
    project: flags.project,
    contextGraph: flags['context-graph'],
    title: flags.title,
    body: flags.body,
    author: flags.author || 'operator',
    statusTag: flags.status || 'draft',
    citations: flags.cite,
    derivedFrom: flags.derived,
  }, { dryRun: Boolean(flags.dryRun) });
  console.log(JSON.stringify(res, null, 2));
} else if (cmd === 'search') {
  const res = await engine.search({ query: flags.query, scope: flags.scope || 'wm+swm', contextGraph: flags['context-graph'] });
  console.log(JSON.stringify(res, null, 2));
} else if (cmd === 'catchup') {
  const res = await engine.catchup({ contextGraph: flags['context-graph'], sinceCursor: flags.cursor || null });
  console.log(JSON.stringify(res, null, 2));
} else if (cmd === 'compile') {
  const synced = await engine.catchup({ contextGraph: flags['context-graph'] });
  const artifacts = Array.isArray(synced?.items) ? synced.items.map((x) => x.payload || x) : [];
  const res = engine.compileWikiMarkdown({ project: flags.project, contextGraph: flags['context-graph'], artifacts });
  console.log(res.markdown);
} else {
  console.error(`Unknown command: ${cmd}`);
  process.exit(1);
}
