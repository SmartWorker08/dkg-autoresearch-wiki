// Authenticated HTTP client for the OriginTrail DKG v10 node HTTP API (Working Memory & Shared Memory).
// Uses only Node 22 standard library (fetch). Strictly refuses non-loopback HTTP unless explicitly allowed,
// and never calls Verified Memory endpoints (/publish, /endorse, /verify, /update) in Round 1.

const DEFAULT_API_URL = 'http://127.0.0.1:9200';

export function normalizeBaseUrl(raw = DEFAULT_API_URL) {
  const url = new URL(String(raw || DEFAULT_API_URL).trim());
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new Error(`DKG_API_URL must use http or https (got ${url.protocol})`);
  }
  const isLoopback = ['127.0.0.1', 'localhost', '::1', '[::1]'].includes(url.hostname);
  if (url.protocol === 'http:' && !isLoopback) {
    throw new Error(`Refusing plaintext http DKG_API_URL for non-loopback host "${url.hostname}"; use https`);
  }
  return url.toString().replace(/\/$/, '');
}

export function createDkgClient({
  apiUrl = process.env.DKG_API_URL || DEFAULT_API_URL,
  authToken = process.env.DKG_AUTH_TOKEN || '',
  fetchImpl = fetch,
  timeoutMs = 15000,
} = {}) {
  const base = normalizeBaseUrl(apiUrl);

  async function request(method, path, body = undefined) {
    const headers = { Accept: 'application/json' };
    if (authToken) headers.Authorization = `Bearer ${authToken}`;
    if (body !== undefined) headers['Content-Type'] = 'application/json';

    const res = await fetchImpl(`${base}${path}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(timeoutMs),
    });
    const text = await res.text();
    let json = null;
    try { json = text ? JSON.parse(text) : null; } catch { json = { raw: text }; }
    if (!res.ok) {
      const detail = json && (json.error || json.message) ? String(json.error || json.message) : text.slice(0, 200);
      const err = new Error(`DKG API ${method} ${path} failed (${res.status}): ${detail}`);
      err.status = res.status;
      err.body = json;
      throw err;
    }
    return json;
  }

  return {
    base,
    // Working Memory (WM)
    depositTurn: (payload) => request('POST', '/api/memory/turn', payload),
    createAssertion: (payload) => request('POST', '/api/assertion/create', payload),
    writeAssertion: (name, payload) => request('POST', `/api/assertion/${encodeURIComponent(name)}/write`, payload),

    // Shared Working Memory (SWM) — Context Graphs, SubGraphs, gossip catchup, Curator-gated SHARE
    createContextGraph: (payload) => request('POST', '/api/context-graph/create', payload),
    listContextGraphs: () => request('GET', '/api/context-graph/list'),
    createSubGraph: (payload) => request('POST', '/api/sub-graph/create', payload),
    listSubGraphs: (contextGraph) => request('GET', `/api/sub-graph/list?contextGraph=${encodeURIComponent(contextGraph)}`),
    shareAssertion: (name, payload) => request('POST', `/api/assertion/${encodeURIComponent(name)}/promote`, payload),
    catchupSharedMemory: (payload) => request('POST', '/api/shared-memory/catchup', payload),

    // Cross-layer read-only retrieval (WM + SWM)
    searchMemory: (payload) => request('POST', '/api/memory/search', payload),
    sparqlQuery: (sparql, scope = 'wm+swm') => request('POST', '/api/query', { query: sparql, scope }),
  };
}
