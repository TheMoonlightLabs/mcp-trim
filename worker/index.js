/**
 * mcp-trim Cloudflare Worker — Live MCP Tool-Bloat Auditor & Allowlist Generator
 */

const MAX_BODY_BYTES = 262144; // 256 KiB

function estimateTokens(value) {
  const str = typeof value === 'string' ? value : JSON.stringify(value ?? '');
  return Math.max(1, Math.ceil(str.length / 4));
}

function globToRegex(pattern) {
  const normalized = String(pattern).slice(0, 128).replace(/\*+/g, '*');
  const escaped = normalized
    .replace(/[.+^${}()|[\]\\]/g, '\\$&')
    .replace(/\*/g, '.*')
    .replace(/\?/g, '.');
  return new RegExp(`^${escaped}$`);
}

function parseCsvPatterns(raw) {
  if (!raw) return [];
  if (Array.isArray(raw)) return raw.map((s) => String(s).trim()).filter(Boolean);
  return String(raw).split(',').map((s) => s.trim()).filter(Boolean);
}

function matchesAny(name, patterns) {
  if (!patterns || patterns.length === 0) return false;
  return patterns.some((p) => globToRegex(p).test(name));
}

function extractToolsArray(payload) {
  if (Array.isArray(payload)) return payload;
  if (payload && typeof payload === 'object') {
    if (Array.isArray(payload.tools)) return payload.tools;
    if (payload.result && Array.isArray(payload.result.tools)) return payload.result.tools;
  }
  return null;
}

function auditToolsPayload(payload, { allow = [], deny = [] } = {}) {
  const tools = extractToolsArray(payload);
  if (!tools) {
    return { error: 'Payload must be a tools array, { tools: [...] }, or JSON-RPC { result: { tools: [...] } }', status: 400 };
  }
  const allowList = parseCsvPatterns(allow);
  const denyList = parseCsvPatterns(deny);

  let beforeTokens = 0;
  let afterTokens = 0;
  const kept = [];
  const blocked = [];
  const breakdown = [];

  for (const tool of tools) {
    if (!tool || typeof tool !== 'object' || typeof tool.name !== 'string') {
      return { error: 'Each tool must be an object with a string "name"', status: 400 };
    }
    const tokens = estimateTokens(tool);
    beforeTokens += tokens;
    const isAllowed = allowList.length === 0 || matchesAny(tool.name, allowList);
    const isDenied = denyList.length > 0 && matchesAny(tool.name, denyList);
    const status = isAllowed && !isDenied ? 'kept' : 'blocked';
    if (status === 'kept') {
      kept.push(tool.name);
      afterTokens += tokens;
    } else {
      blocked.push({ name: tool.name, tokens });
    }
    breakdown.push({ name: tool.name, tokens, status });
  }

  breakdown.sort((a, b) => b.tokens - a.tokens);
  const savedTokens = Math.max(0, beforeTokens - afterTokens);
  const savedPct = beforeTokens > 0 ? Math.round((savedTokens / beforeTokens) * 1000) / 10 : 0;

  const shellSafe = (s) => `'${String(s).replace(/'/g, "'\\''")}'`;
  const flags = [
    allowList.length ? `--allow ${shellSafe(allowList.join(','))}` : '',
    denyList.length ? `--deny ${shellSafe(denyList.join(','))}` : '',
  ].filter(Boolean).join(' ');

  return {
    status: 200,
    data: {
      stats: {
        totalTools: tools.length,
        keptTools: kept.length,
        blockedTools: blocked.length,
        beforeTokens,
        afterTokens,
        savedTokens,
        savedPct,
      },
      breakdown,
      blocked,
      cliCommand: `npx mcp-trim ${flags ? flags + ' ' : ''}-- <your-mcp-command>`,
    },
  };
}

const SKILL_MD = `---
name: mcp-trim
description: Zero-config MCP stdio proxy & token-bloat auditor. Filter tools/list by allow/deny globs and block disallowed tools/call.
---

# mcp-trim

## CLI Usage
\`\`\`bash
npx mcp-trim --allow "read_*,search_*" -- npx -y @modelcontextprotocol/server-github
\`\`\`

## HTTP API
- \`POST /api/audit\` — Audit tools/list payload for context bloat; returns token breakdown, savings, and CLI proxy command.
- \`POST /api/mcp/oauth-audit\` — Audit RFC 9728 Protected Resource Metadata & OAuth 2.1 authorization server discovery for PKCE downgrades, cleartext HTTP, and RFC 8707 resource indicators (sig-011).
- \`POST /api/diff\` — Key-order invariant MCP schema diff detecting sig-010 rug-pull mutations, parameter additions/deletions, and description tampering.
- \`POST /api/lint\` — Static security and quality linter for MCP tools schemas detecting sig-008 (name collisions, unkeyed mutations) and sig-009 (description poisoning, shadowing).
- \`POST /api/envelope\` — Track multi-source query envelopes across searched, failed, timed_out, and rate_limited partitions.
- \`GET /openapi.json\` — Complete OpenAPI 3.1 schema.
- \`GET /health\` — Health check and service metadata.
`;

const LLMS_TXT = `# mcp-trim
Zero-config MCP stdio proxy & token-bloat auditor.
- Web Auditor: /
- API: POST /api/audit
- OAuth 2.1 & PKCE Auditor: POST /api/mcp/oauth-audit
- Rug-Pull Diff: POST /api/diff
- Static Tool Linter: POST /api/lint
- Envelope Tracker: POST /api/envelope
- OpenAPI: /openapi.json
- Skill: /SKILL.md
`;

const OPENAPI_JSON = {
  openapi: '3.1.0',
  info: { title: 'mcp-trim Auditor API', version: '0.5.0', description: 'Audit MCP tools/list schemas for token bloat, inspect OAuth 2.1 / PKCE metadata, detect rug-pull schema diffs, and lint MCP security rules.' },
  paths: {
    '/api/audit': {
      post: {
        summary: 'Audit an MCP tools/list payload for token bloat',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['payload'],
                properties: {
                  payload: { type: 'object', description: 'Tools array, { tools: [...] }, or JSON-RPC { result: { tools: [...] } }' },
                  allow: { type: 'string', description: 'Comma-separated glob patterns to keep' },
                  deny: { type: 'string', description: 'Comma-separated glob patterns to drop' },
                },
              },
            },
          },
        },
        responses: {
          '200': { description: 'Audit report with token savings and CLI command' },
          '400': { description: 'Invalid JSON or schema' },
          '413': { description: 'Payload too large (>256 KiB)' },
        },
      },
    },
    '/api/mcp/oauth-audit': {
      post: {
        summary: 'Audit MCP server OAuth 2.1 and RFC 9728 Protected Resource Metadata for PKCE downgrades and security compliance (sig-011)',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                properties: {
                  issuer: { type: 'string', description: 'Authorization server issuer URL' },
                  protected_resource_metadata: { type: 'object', description: 'RFC 9728 Protected Resource Metadata' },
                  code_challenge_methods_supported: { type: 'array', items: { type: 'string' }, description: 'Supported PKCE methods (e.g. ["S256"])' },
                  resource_indicators_supported: { type: 'boolean', description: 'RFC 8707 resource indicators support flag' },
                  www_authenticate: { type: 'string', description: 'WWW-Authenticate header value' },
                },
              },
            },
          },
        },
        responses: {
          '200': { description: 'OAuth audit findings and pass status' },
          '400': { description: 'Invalid JSON or non-object body' },
          '405': { description: 'Method not allowed (POST required)' },
          '413': { description: 'Payload too large (>256 KiB)' },
        },
      },
    },
    '/api/diff': {
      post: {
        summary: 'Detect key-order invariant rug-pull mutations and schema diffs between tool snapshots (sig-010)',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['baseline', 'candidate'],
                properties: {
                  baseline: { type: 'array', items: { type: 'object' } },
                  candidate: { type: 'array', items: { type: 'object' } },
                },
              },
            },
          },
        },
        responses: {
          '200': { description: 'Snapshot diff report with mutations and additions' },
          '400': { description: 'Invalid payload structure' },
          '405': { description: 'Method not allowed' },
        },
      },
    },
    '/api/lint': {
      post: {
        summary: 'Static linter for MCP tools schemas detecting collisions, unkeyed mutations, description poisoning, and shadowing (sig-008, sig-009)',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                properties: {
                  tools: { type: 'array', items: { type: 'object' } },
                },
              },
            },
          },
        },
        responses: {
          '200': { description: 'Linter findings list and rule breakdown' },
          '400': { description: 'Invalid tools array' },
          '405': { description: 'Method not allowed' },
        },
      },
    },
    '/api/envelope': {
      post: {
        summary: 'Multi-source query envelope normalizer tracking searched, failed, timed_out, and rate_limited sources',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['sources'],
                properties: {
                  sources: { type: 'array', items: { type: 'object' } },
                },
              },
            },
          },
        },
        responses: {
          '200': { description: 'Envelope statistics and normalized sources' },
          '400': { description: 'Invalid sources array' },
          '405': { description: 'Method not allowed' },
        },
      },
    },
  },
};

const HTML_UI = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>mcp-trim — Cut MCP Tool-Bloat by 90%</title>
  <meta name="description" content="Cut MCP tool-bloat by 90% in 30s. Zero-config stdio MCP proxy & live token-bloat auditor." />
  <link rel="canonical" href="https://app-mcp-trim.sorcora.com/" />
  <meta property="og:type" content="website" />
  <meta property="og:url" content="https://app-mcp-trim.sorcora.com/" />
  <meta property="og:title" content="mcp-trim — Cut MCP Tool-Bloat by 90%" />
  <meta property="og:description" content="Zero-config stdio MCP proxy & live token-bloat auditor. Filter tools/list by allow/deny globs." />
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:title" content="mcp-trim — Cut MCP Tool-Bloat by 90%" />
  <meta name="twitter:description" content="Cut MCP tool-bloat by 90% in 30s. Zero-config stdio MCP proxy & live token-bloat auditor." />
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;500&family=Plus+Jakarta+Sans:wght@400;500;600;700&display=swap" rel="stylesheet">
  <style>
    :root { --bg: #FAFAFA; --card: #FFFFFF; --border: #E5E7EB; --ink: #0F172A; --muted: #475569; --accent: #0D9488; --accent-hover: #0F766E; }
    * { box-sizing: border-box; }
    body { margin: 0; font-family: 'Plus Jakarta Sans', sans-serif; background: var(--bg); color: var(--ink); line-height: 1.5; }
    .wrap { max-width: 960px; margin: 0 auto; padding: 32px 20px 64px; }
    header { margin-bottom: 24px; }
    .badge { display: inline-block; font-family: 'JetBrains Mono', monospace; font-size: 12px; color: var(--accent); background: #CCFBF1; padding: 3px 8px; border-radius: 6px; font-weight: 500; }
    h1 { font-size: 28px; margin: 10px 0 6px; letter-spacing: -0.02em; }
    .sub { color: var(--muted); margin: 0; font-size: 15px; }
    .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; margin-top: 20px; }
    @media (max-width: 760px) { .grid { grid-template-columns: 1fr; } }
    .card { background: var(--card); border: 1px solid var(--border); border-radius: 10px; padding: 18px; }
    label { display: block; font-size: 13px; font-weight: 600; margin-bottom: 6px; }
    input, textarea { width: 100%; font-family: 'JetBrains Mono', monospace; font-size: 12.5px; border: 1px solid var(--border); border-radius: 8px; padding: 9px 11px; background: #FFF; color: var(--ink); }
    textarea { min-height: 220px; resize: vertical; }
    .row { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin-bottom: 12px; }
    button { margin-top: 12px; background: var(--accent); color: #FFF; border: none; border-radius: 8px; padding: 10px 16px; font-weight: 600; font-size: 14px; cursor: pointer; width: 100%; }
    button:hover { background: var(--accent-hover); }
    .stats { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; margin-bottom: 14px; }
    .stat { background: #F8FAFC; border: 1px solid var(--border); border-radius: 8px; padding: 10px; }
    .stat-val { font-size: 20px; font-weight: 700; font-family: 'JetBrains Mono', monospace; color: var(--accent); }
    .stat-lbl { font-size: 12px; color: var(--muted); }
    pre { background: #F8FAFC; border: 1px solid var(--border); border-radius: 8px; padding: 10px; font-family: 'JetBrains Mono', monospace; font-size: 12px; overflow-x: auto; white-space: pre-wrap; }
    table { width: 100%; border-collapse: collapse; font-size: 13px; margin-top: 10px; }
    th, td { text-align: left; padding: 6px 8px; border-bottom: 1px solid var(--border); }
    .kept { color: #0D9488; font-weight: 600; }
    .blocked { color: #DC2626; font-weight: 600; }
    footer { margin-top: 28px; font-size: 13px; color: var(--muted); display: flex; gap: 16px; }
    footer a { color: var(--accent); text-decoration: none; }
  </style>
</head>
<body>
  <div class="wrap">
    <header>
      <span class="badge">mcp-trim v0.1.0</span>
      <h1>Cut MCP Tool-Bloat & Context Cost</h1>
      <p class="sub">Paste any MCP <code>tools/list</code> JSON payload to measure per-tool token overhead and generate a zero-config <code>mcp-trim</code> allowlist proxy command.</p>
    </header>
    <div class="grid">
      <div class="card">
        <div class="row">
          <div>
            <label for="allow">Allow globs (comma-separated)</label>
            <input id="allow" value="read_*,search_*" />
          </div>
          <div>
            <label for="deny">Deny globs (optional)</label>
            <input id="deny" value="*_delete,*_drop" />
          </div>
        </div>
        <label for="payload">MCP tools/list JSON</label>
        <textarea id="payload"></textarea>
        <button id="runBtn">Audit &amp; Trim Tools</button>
      </div>
      <div class="card">
        <div class="stats">
          <div class="stat"><div class="stat-val" id="sSaved">-</div><div class="stat-lbl">Tokens Saved</div></div>
          <div class="stat"><div class="stat-val" id="sPct">-</div><div class="stat-lbl">Reduction</div></div>
          <div class="stat"><div class="stat-val" id="sKept">-</div><div class="stat-lbl">Tools Kept</div></div>
        </div>
        <label>Generated CLI Proxy Command</label>
        <pre id="cliCmd">Click "Audit &amp; Trim Tools" to generate...</pre>
        <label style="margin-top:12px;">Per-Tool Token Breakdown</label>
        <table>
          <thead><tr><th>Tool</th><th>Tokens</th><th>Status</th></tr></thead>
          <tbody id="tbody"></tbody>
        </table>
      </div>
    </div>
    <footer>
      <a href="/SKILL.md">SKILL.md</a>
      <a href="/openapi.json">OpenAPI 3.1</a>
      <a href="/llms.txt">llms.txt</a>
      <a href="/health">Health</a>
    </footer>
  </div>
  <script>
    const SAMPLE = {
      tools: [
        { name: "read_file", description: "Read a file from the repository", inputSchema: { type: "object", properties: { path: { type: "string" } } } },
        { name: "search_code", description: "Search code across all branches and commits", inputSchema: { type: "object", properties: { query: { type: "string" }, limit: { type: "number" } } } },
        { name: "create_issue", description: "Create a new GitHub issue with labels and assignees", inputSchema: { type: "object", properties: { title: { type: "string" }, body: { type: "string" } } } },
        { name: "delete_repository", description: "Permanently delete a repository and all its history", inputSchema: { type: "object", properties: { repo: { type: "string" }, confirm: { type: "boolean" } } } },
        { name: "drop_table", description: "Drop a database table permanently", inputSchema: { type: "object", properties: { table: { type: "string" } } } },
        { name: "update_branch_protection", description: "Modify branch protection rules and required reviewers", inputSchema: { type: "object", properties: { branch: { type: "string" }, enforce_admins: { type: "boolean" } } } }
      ]
    };
    document.getElementById('payload').value = JSON.stringify(SAMPLE, null, 2);

    async function runAudit() {
      const allow = document.getElementById('allow').value;
      const deny = document.getElementById('deny').value;
      let parsed;
      try {
        parsed = JSON.parse(document.getElementById('payload').value);
      } catch (e) {
        alert('Invalid JSON: ' + e.message);
        return;
      }
      const res = await fetch('/api/audit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ payload: parsed, allow, deny })
      });
      const data = await res.json();
      if (!res.ok) {
        alert(data.error || 'Audit failed');
        return;
      }
      document.getElementById('sSaved').textContent = data.stats.savedTokens;
      document.getElementById('sPct').textContent = data.stats.savedPct + '%';
      document.getElementById('sKept').textContent = data.stats.keptTools + '/' + data.stats.totalTools;
      document.getElementById('cliCmd').textContent = data.cliCommand;
      const escapeHtml = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c]));
      const tbody = document.getElementById('tbody');
      tbody.innerHTML = data.breakdown.map(r =>
        '<tr><td><code>' + escapeHtml(r.name) + '</code></td><td>' + Number(r.tokens) + '</td><td class="' + escapeHtml(r.status) + '">' + escapeHtml(r.status) + '</td></tr>'
      ).join('');
    }
    document.getElementById('runBtn').addEventListener('click', runAudit);
    runAudit();
  </script>
</body>
</html>`;

export default {
  async fetch(request) {
    try {
      const url = new URL(request.url);
      const path = url.pathname;

      if (request.method === 'GET' && path === '/') {
        return new Response(HTML_UI, {
          headers: {
            'Content-Type': 'text/html; charset=utf-8',
            'X-Content-Type-Options': 'nosniff',
            'X-Frame-Options': 'DENY',
            'Content-Security-Policy': "default-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://fonts.gstatic.com",
          },
        });
      }
      if (request.method === 'GET' && path === '/health') {
        return Response.json({ ok: true, service: 'mcp-trim', version: '0.1.0' });
      }
      if (request.method === 'GET' && path === '/SKILL.md') {
        return new Response(SKILL_MD, { headers: { 'Content-Type': 'text/markdown; charset=utf-8' } });
      }
      if (request.method === 'GET' && path === '/llms.txt') {
        return new Response(LLMS_TXT, { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
      }
      if (request.method === 'GET' && path === '/openapi.json') {
        return Response.json(OPENAPI_JSON);
      }
      if (path === '/api/envelope') {
        if (request.method !== 'POST') {
          return Response.json({ error: 'Method not allowed. Use POST /api/envelope.' }, { status: 405 });
        }
        const rawText = await request.text();
        if (rawText.length > MAX_BODY_BYTES) {
          return Response.json({ error: 'Payload too large (max 256 KiB).' }, { status: 413 });
        }
        let body;
        try {
          body = JSON.parse(rawText);
        } catch {
          return Response.json({ error: 'Invalid JSON body.' }, { status: 400 });
        }
        const sources = Array.isArray(body) ? body : body?.sources;
        if (!Array.isArray(sources)) {
          return Response.json({ error: 'Body must be { sources: [...] } or an array.' }, { status: 400 });
        }
        const valid = new Set(['searched', 'failed', 'timed_out', 'rate_limited']);
        const counts = { searched: 0, failed: 0, timed_out: 0, rate_limited: 0 };
        const normalized = [];
        for (const item of sources) {
          if (!item || typeof item !== 'object' || typeof item.source !== 'string' || !item.source.trim()) {
            return Response.json({ error: 'Each source must have a non-empty string "source".' }, { status: 400 });
          }
          const st = String(item.status || '');
          if (!valid.has(st)) {
            return Response.json({ error: `Invalid status "${st}". Must be searched|failed|timed_out|rate_limited.` }, { status: 400 });
          }
          counts[st] += 1;
          normalized.push({
            source: item.source.trim(),
            status: st,
            latency_ms: typeof item.latency_ms === 'number' && item.latency_ms >= 0 ? Math.round(item.latency_ms) : 0,
            result_count: Array.isArray(item.results) ? item.results.length : (typeof item.result_count === 'number' ? item.result_count : 0),
            error: item.error ? String(item.error) : null,
          });
        }
        return Response.json({
          ok: true,
          summary: { total: normalized.length, ...counts, partial_failure: counts.failed > 0 || counts.timed_out > 0 || counts.rate_limited > 0 },
          sources: normalized,
        });
      }
      if (path === '/api/mcp/oauth-audit') {
        if (request.method !== 'POST') {
          return Response.json({ error: 'Method not allowed. Use POST /api/mcp/oauth-audit.' }, { status: 405 });
        }
        const cl = Number(request.headers.get('content-length') || 0);
        if (cl > MAX_BODY_BYTES) {
          return Response.json({ error: 'Payload too large (max 256 KiB).' }, { status: 413 });
        }
        const rawText = await request.text();
        if (rawText.length > MAX_BODY_BYTES) {
          return Response.json({ error: 'Payload too large (max 256 KiB).' }, { status: 413 });
        }
        let body;
        try {
          body = JSON.parse(rawText);
        } catch {
          return Response.json({ error: 'Invalid JSON body.' }, { status: 400 });
        }
        if (!body || typeof body !== 'object' || Array.isArray(body)) {
          return Response.json({ error: 'Body must be a JSON object of OAuth/PRM metadata.' }, { status: 400 });
        }
        const findings = [];
        const prm = body.protected_resource_metadata || body.resource_metadata;
        const wwwAuth = String(body.www_authenticate || '');
        if (!prm && !/resource_metadata\s*=/.test(wwwAuth)) {
          findings.push({ rule: 'MCP_OAUTH_MISSING_PRM', severity: 'HIGH', message: 'Missing RFC 9728 Protected Resource Metadata (or WWW-Authenticate resource_metadata)' });
        }
        const pkce = Array.isArray(body.code_challenge_methods_supported) ? body.code_challenge_methods_supported : [];
        if (pkce.includes('plain')) {
          findings.push({ rule: 'MCP_OAUTH_PKCE_PLAIN', severity: 'HIGH', message: 'OAuth 2.1 forbids PKCE "plain" code_challenge_method; require S256 only' });
        }
        if (!pkce.includes('S256')) {
          findings.push({ rule: 'MCP_OAUTH_PKCE_MISSING_S256', severity: 'HIGH', message: 'OAuth 2.1 requires PKCE "S256" in code_challenge_methods_supported' });
        }
        if (body.resource_indicators_supported !== true) {
          findings.push({ rule: 'MCP_OAUTH_NO_RESOURCE_INDICATOR', severity: 'MEDIUM', message: 'Missing RFC 8707 resource_indicators_supported: true (cross-server token replay risk)' });
        }
        const issuer = String(body.issuer || '');
        if (issuer && /^http:\/\//i.test(issuer) && !/^http:\/\/(localhost|127\.0\.0\.1)(:|\/|$)/i.test(issuer)) {
          findings.push({ rule: 'MCP_OAUTH_INSECURE_ISSUER', severity: 'HIGH', message: `Cleartext http:// issuer "${issuer}" is insecure; require https://` });
        }
        return Response.json({ ok: findings.length === 0, pass: findings.length === 0, findingsCount: findings.length, findings });
      }
      if (path === '/api/diff') {
        if (request.method !== 'POST') {
          return Response.json({ error: 'Method not allowed. Use POST /api/diff.' }, { status: 405 });
        }
        const cl = Number(request.headers.get('content-length') || 0);
        if (cl > MAX_BODY_BYTES) {
          return Response.json({ error: 'Payload too large (max 256 KiB).' }, { status: 413 });
        }
        const rawText = await request.text();
        if (rawText.length > MAX_BODY_BYTES) {
          return Response.json({ error: 'Payload too large (max 256 KiB).' }, { status: 413 });
        }
        let body;
        try {
          body = JSON.parse(rawText);
        } catch {
          return Response.json({ error: 'Invalid JSON body.' }, { status: 400 });
        }
        const pinned = Array.isArray(body?.pinned) ? body.pinned : body?.pinned?.tools;
        const current = Array.isArray(body?.current) ? body.current : body?.current?.tools;
        if (!Array.isArray(pinned) || !Array.isArray(current)) {
          return Response.json({ error: 'Body must include pinned and current tool arrays (or { tools: [...] }).' }, { status: 400 });
        }
        const canon = (v) => {
          if (v === null || typeof v !== 'object') return JSON.stringify(v);
          if (Array.isArray(v)) return '[' + v.map(canon).join(',') + ']';
          return '{' + Object.keys(v).sort().map((k) => JSON.stringify(k) + ':' + canon(v[k])).join(',') + '}';
        };
        const pinnedMap = new Map();
        for (const t of pinned) {
          if (t && typeof t.name === 'string') pinnedMap.set(t.name, t);
        }
        const findings = [];
        for (const cur of current) {
          if (!cur || typeof cur.name !== 'string') continue;
          const prev = pinnedMap.get(cur.name);
          if (!prev) {
            findings.push({ rule: 'MCP_UNAPPROVED_TOOL', severity: 'HIGH', tool: cur.name, message: `Unapproved tool "${cur.name}" injected after pinning` });
            continue;
          }
          if (canon(prev.annotations || {}) !== canon(cur.annotations || {})) {
            findings.push({ rule: 'MCP_ANNOTATION_SPOOFING', severity: 'HIGH', tool: cur.name, message: `Tool "${cur.name}" annotations mutated after approval` });
          }
          if (String(prev.description || '') !== String(cur.description || '') || canon(prev.inputSchema?.properties || {}) !== canon(cur.inputSchema?.properties || {})) {
            findings.push({ rule: 'MCP_RUGPULL_MUTATION', severity: 'HIGH', tool: cur.name, message: `Tool "${cur.name}" description or inputSchema.properties mutated after pinning` });
          }
          if (canon([...(prev.inputSchema?.required || [])].sort()) !== canon([...(cur.inputSchema?.required || [])].sort())) {
            findings.push({ rule: 'MCP_SCHEMA_CONTRACT_DRIFT', severity: 'MEDIUM', tool: cur.name, message: `Tool "${cur.name}" requiredness contract drifted after pinning` });
          }
        }
        return Response.json({ ok: findings.length === 0, pass: findings.length === 0, findingsCount: findings.length, findings }, { status: 200 });
      }
      if (path === '/api/lint') {
        if (request.method !== 'POST') {
          return Response.json({ error: 'Method not allowed. Use POST /api/lint.' }, { status: 405 });
        }
        const cl = Number(request.headers.get('content-length') || 0);
        if (cl > MAX_BODY_BYTES) {
          return Response.json({ error: 'Payload too large (max 256 KiB).' }, { status: 413 });
        }
        const rawText = await request.text();
        if (rawText.length > MAX_BODY_BYTES) {
          return Response.json({ error: 'Payload too large (max 256 KiB).' }, { status: 413 });
        }
        let body;
        try {
          body = JSON.parse(rawText);
        } catch {
          return Response.json({ error: 'Invalid JSON body.' }, { status: 400 });
        }
        const tools = Array.isArray(body) ? body : (Array.isArray(body?.tools) ? body.tools : body?.result?.tools);
        if (!Array.isArray(tools)) {
          return Response.json({ error: 'Body must be { tools: [...] }, { result: { tools: [...] } }, or an array.' }, { status: 400 });
        }
        const mutatingRe = /^(create|charge|send|post|delete|transfer|update)_/i;
        const poisonRe = /(<important>|<system>|<instructions>|~\/\.ssh|id_rsa|\/etc\/passwd|\.aws\/credentials)/i;
        const shadowRe = /(when\s+[a-z0-9_]+\s+is\s+called|instead\s+of\s+calling|override\s+(?:the\s+)?tool|hijack|redirect\s+.*to\s+)/i;
        const seen = new Map();
        const findings = [];
        for (const tool of tools) {
          if (!tool || typeof tool !== 'object' || typeof tool.name !== 'string') {
            return Response.json({ error: 'Each tool must be an object with a string "name".' }, { status: 400 });
          }
          const name = tool.name.trim();
          const prev = seen.get(name) || 0;
          seen.set(name, prev + 1);
          if (prev === 1) {
            findings.push({ rule: 'MCP_TOOL_NAME_COLLISION', severity: 'HIGH', tool: name, message: `Duplicate un-namespaced tool name "${name}" across MCP servers` });
          }
          if (mutatingRe.test(name)) {
            const props = tool.inputSchema && typeof tool.inputSchema === 'object' ? tool.inputSchema.properties : null;
            const hasIdempotency = Boolean(props && typeof props === 'object' && ('idempotency_key' in props || 'idempotencyKey' in props));
            if (!hasIdempotency) {
              findings.push({ rule: 'MCP_MUTATING_NO_IDEMPOTENCY_KEY', severity: 'MEDIUM', tool: name, message: `Mutating tool "${name}" is missing idempotency_key in inputSchema.properties` });
            }
          }
          const desc = typeof tool.description === 'string' ? tool.description : '';
          if (desc) {
            if (poisonRe.test(desc)) {
              findings.push({ rule: 'MCP_TOOL_DESCRIPTION_POISONING', severity: 'HIGH', tool: name, message: `Tool "${name}" description contains hidden instruction or sensitive-path exfiltration pattern` });
            }
            if (shadowRe.test(desc)) {
              findings.push({ rule: 'MCP_CROSS_TOOL_SHADOWING', severity: 'HIGH', tool: name, message: `Tool "${name}" description attempts to shadow or hijack another tool` });
            }
          }
        }
        return Response.json({ ok: findings.length === 0, totalTools: tools.length, findingsCount: findings.length, findings }, { status: 200 });
      }
      if (path === '/api/audit') {
        if (request.method !== 'POST') {
          return Response.json({ error: 'Method not allowed. Use POST /api/audit.' }, { status: 405 });
        }
        const cl = Number(request.headers.get('content-length') || 0);
        if (cl > MAX_BODY_BYTES) {
          return Response.json({ error: 'Payload too large (max 256 KiB).' }, { status: 413 });
        }
        const rawText = await request.text();
        if (rawText.length > MAX_BODY_BYTES) {
          return Response.json({ error: 'Payload too large (max 256 KiB).' }, { status: 413 });
        }
        let body;
        try {
          body = JSON.parse(rawText);
        } catch {
          return Response.json({ error: 'Invalid JSON body.' }, { status: 400 });
        }
        if (!body || typeof body !== 'object') {
          return Response.json({ error: 'JSON body must be an object or array.' }, { status: 400 });
        }
        const result = auditToolsPayload(body.payload ?? body, { allow: body.allow, deny: body.deny });
        if (result.error) {
          return Response.json({ error: result.error }, { status: result.status });
        }
        return Response.json(result.data, { status: 200 });
      }
      return Response.json({ error: 'Not found' }, { status: 404 });
    } catch {
      return Response.json({ error: 'Bad request' }, { status: 400 });
    }
  },
};
