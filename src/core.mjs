/**
 * Core filtering & token-bloat auditing logic for mcp-trim.
 * Zero external dependencies.
 */

export function estimateTokens(value) {
  const str = typeof value === 'string' ? value : JSON.stringify(value ?? '');
  return Math.max(1, Math.ceil(str.length / 4));
}

export function globToRegex(pattern) {
  const normalized = String(pattern).slice(0, 128).replace(/\*+/g, '*');
  const escaped = normalized
    .replace(/[.+^${}()|[\]\\]/g, '\\$&')
    .replace(/\*/g, '.*')
    .replace(/\?/g, '.');
  return new RegExp(`^${escaped}$`);
}

export function matchesAny(name, patterns) {
  if (!patterns || patterns.length === 0) return false;
  return patterns.some((p) => globToRegex(p).test(name));
}

export function parseCsvPatterns(raw) {
  if (!raw) return [];
  if (Array.isArray(raw)) {
    return raw.map((s) => String(s).trim()).filter(Boolean);
  }
  return String(raw)
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

export function extractToolsArray(payload) {
  if (Array.isArray(payload)) return payload;
  if (payload && typeof payload === 'object') {
    if (Array.isArray(payload.tools)) return payload.tools;
    if (payload.result && Array.isArray(payload.result.tools)) return payload.result.tools;
  }
  return null;
}

export function filterTools(tools, { allow = [], deny = [] } = {}) {
  if (!Array.isArray(tools)) {
    throw new Error('tools must be an array');
  }
  const allowList = parseCsvPatterns(allow);
  const denyList = parseCsvPatterns(deny);

  const kept = [];
  const blocked = [];
  let beforeTokens = 0;
  let afterTokens = 0;

  for (const tool of tools) {
    if (!tool || typeof tool !== 'object' || typeof tool.name !== 'string') {
      throw new Error('Each tool must be an object with a string "name"');
    }
    const tokens = estimateTokens(tool);
    beforeTokens += tokens;

    const isAllowed = allowList.length === 0 || matchesAny(tool.name, allowList);
    const isDenied = denyList.length > 0 && matchesAny(tool.name, denyList);

    if (isAllowed && !isDenied) {
      kept.push({ ...tool, _tokens: tokens });
      afterTokens += tokens;
    } else {
      blocked.push({ name: tool.name, tokens });
    }
  }

  const savedTokens = Math.max(0, beforeTokens - afterTokens);
  const savedPct = beforeTokens > 0 ? Math.round((savedTokens / beforeTokens) * 1000) / 10 : 0;

  return {
    kept,
    blocked,
    stats: {
      totalTools: tools.length,
      keptTools: kept.length,
      blockedTools: blocked.length,
      beforeTokens,
      afterTokens,
      savedTokens,
      savedPct,
    },
  };
}

export function isToolAllowed(toolName, { allow = [], deny = [] } = {}) {
  const allowList = parseCsvPatterns(allow);
  const denyList = parseCsvPatterns(deny);
  const isAllowed = allowList.length === 0 || matchesAny(toolName, allowList);
  const isDenied = denyList.length > 0 && matchesAny(toolName, denyList);
  return isAllowed && !isDenied;
}

export function auditToolsPayload(payload, { allow = [], deny = [] } = {}) {
  const tools = extractToolsArray(payload);
  if (!tools) {
    throw new Error('Payload must be a tools array, { tools: [...] }, or JSON-RPC { result: { tools: [...] } }');
  }
  const { kept, blocked, stats } = filterTools(tools, { allow, deny });
  const breakdown = tools
    .map((t) => ({
      name: t.name,
      tokens: estimateTokens(t),
      status: kept.some((k) => k.name === t.name) ? 'kept' : 'blocked',
    }))
    .sort((a, b) => b.tokens - a.tokens);

  const allowArg = parseCsvPatterns(allow).join(',');
  const denyArg = parseCsvPatterns(deny).join(',');
  const shellSafe = (s) => `'${String(s).replace(/'/g, "'\\''")}'`;
  const flags = [
    allowArg ? `--allow ${shellSafe(allowArg)}` : '',
    denyArg ? `--deny ${shellSafe(denyArg)}` : '',
  ]
    .filter(Boolean)
    .join(' ');

  return {
    stats,
    breakdown,
    blocked,
    cliCommand: `npx mcp-trim ${flags ? flags + ' ' : ''}-- <your-mcp-command>`,
  };
}

const VALID_SOURCE_STATUSES = new Set(['searched', 'failed', 'timed_out', 'rate_limited']);

export function wrapSourceEnvelope(sources) {
  if (!Array.isArray(sources)) {
    throw new Error('sources must be an array');
  }
  const counts = { searched: 0, failed: 0, timed_out: 0, rate_limited: 0 };
  const normalized = sources.map((item) => {
    if (!item || typeof item !== 'object' || typeof item.source !== 'string' || !item.source.trim()) {
      throw new Error('Each source entry must have a non-empty string "source"');
    }
    const status = String(item.status || '');
    if (!VALID_SOURCE_STATUSES.has(status)) {
      throw new Error(`Invalid status "${status}". Must be one of: searched, failed, timed_out, rate_limited`);
    }
    counts[status] += 1;
    return {
      source: item.source.trim(),
      status,
      latency_ms: typeof item.latency_ms === 'number' && item.latency_ms >= 0 ? Math.round(item.latency_ms) : 0,
      result_count: Array.isArray(item.results) ? item.results.length : (typeof item.result_count === 'number' ? item.result_count : 0),
      error: item.error ? String(item.error) : null,
    };
  });

  const partial_failure = counts.failed > 0 || counts.timed_out > 0 || counts.rate_limited > 0;
  return {
    ok: true,
    summary: {
      total: normalized.length,
      ...counts,
      partial_failure,
    },
    sources: normalized,
  };
}

const MUTATING_PREFIX_RE = /^(create|charge|send|post|delete|transfer|update)_/i;
const POISON_DESC_RE = /(<important>|<system>|<instructions>|~\/\.ssh|id_rsa|\/etc\/passwd|\.aws\/credentials)/i;
const SHADOWING_DESC_RE = /(when\s+[a-z0-9_]+\s+is\s+called|instead\s+of\s+calling|override\s+(?:the\s+)?tool|hijack|redirect\s+.*to\s+)/i;

/**
 * Lint MCP tools/list for sig-008 safety issues:
 * 1. MCP_TOOL_NAME_COLLISION (HIGH): duplicate un-namespaced tool names
 * 2. MCP_MUTATING_NO_IDEMPOTENCY_KEY (MEDIUM): mutating tools missing idempotency_key
 */
export function lintMcpTools(tools) {
  if (!Array.isArray(tools)) {
    throw new Error('tools must be an array');
  }
  const seen = new Map();
  const findings = [];

  for (const tool of tools) {
    if (!tool || typeof tool !== 'object' || typeof tool.name !== 'string') {
      throw new Error('Each tool must be an object with a string "name"');
    }
    const name = tool.name.trim();
    const prev = seen.get(name) || 0;
    seen.set(name, prev + 1);
    if (prev === 1) {
      findings.push({
        rule: 'MCP_TOOL_NAME_COLLISION',
        severity: 'HIGH',
        tool: name,
        message: `Duplicate un-namespaced tool name "${name}" across MCP servers`,
      });
    }

    if (MUTATING_PREFIX_RE.test(name)) {
      const props = tool.inputSchema && typeof tool.inputSchema === 'object' ? tool.inputSchema.properties : null;
      const hasIdempotency = Boolean(props && typeof props === 'object' && ('idempotency_key' in props || 'idempotencyKey' in props));
      if (!hasIdempotency) {
        findings.push({
          rule: 'MCP_MUTATING_NO_IDEMPOTENCY_KEY',
          severity: 'MEDIUM',
          tool: name,
          message: `Mutating tool "${name}" is missing idempotency_key in inputSchema.properties`,
        });
      }
    }

    const desc = typeof tool.description === 'string' ? tool.description : '';
    if (desc) {
      if (POISON_DESC_RE.test(desc)) {
        findings.push({
          rule: 'MCP_TOOL_DESCRIPTION_POISONING',
          severity: 'HIGH',
          tool: name,
          message: `Tool "${name}" description contains hidden instruction or sensitive-path exfiltration pattern`,
        });
      }
      if (SHADOWING_DESC_RE.test(desc)) {
        findings.push({
          rule: 'MCP_CROSS_TOOL_SHADOWING',
          severity: 'HIGH',
          tool: name,
          message: `Tool "${name}" description attempts to shadow or hijack another tool`,
        });
      }
    }
  }

  return {
    ok: findings.length === 0,
    totalTools: tools.length,
    findingsCount: findings.length,
    findings,
  };
}

function canonicalStringify(val) {
  if (val === null || typeof val !== 'object') return JSON.stringify(val);
  if (Array.isArray(val)) return '[' + val.map(canonicalStringify).join(',') + ']';
  const keys = Object.keys(val).sort();
  return '{' + keys.map((k) => JSON.stringify(k) + ':' + canonicalStringify(val[k])).join(',') + '}';
}

export function diffMcpSnapshots(pinned, current) {
  const pinnedTools = Array.isArray(pinned) ? pinned : pinned?.tools;
  const currentTools = Array.isArray(current) ? current : current?.tools;
  if (!Array.isArray(pinnedTools) || !Array.isArray(currentTools)) {
    throw new Error('pinned and current must be tool arrays or { tools: [...] }');
  }
  const pinnedMap = new Map();
  for (const t of pinnedTools) {
    if (t && typeof t.name === 'string') pinnedMap.set(t.name, t);
  }
  const findings = [];
  for (const cur of currentTools) {
    if (!cur || typeof cur.name !== 'string') continue;
    const prev = pinnedMap.get(cur.name);
    if (!prev) {
      findings.push({ rule: 'MCP_UNAPPROVED_TOOL', severity: 'HIGH', tool: cur.name, message: `Unapproved tool "${cur.name}" injected after pinning` });
      continue;
    }
    const prevAnn = canonicalStringify(prev.annotations || {});
    const curAnn = canonicalStringify(cur.annotations || {});
    if (prevAnn !== curAnn) {
      findings.push({ rule: 'MCP_ANNOTATION_SPOOFING', severity: 'HIGH', tool: cur.name, message: `Tool "${cur.name}" annotations mutated after approval` });
    }
    const prevDesc = String(prev.description || '');
    const curDesc = String(cur.description || '');
    const prevProps = canonicalStringify(prev.inputSchema?.properties || {});
    const curProps = canonicalStringify(cur.inputSchema?.properties || {});
    if (prevDesc !== curDesc || prevProps !== curProps) {
      findings.push({ rule: 'MCP_RUGPULL_MUTATION', severity: 'HIGH', tool: cur.name, message: `Tool "${cur.name}" description or inputSchema.properties mutated after pinning` });
    }
    const prevReq = canonicalStringify([...(prev.inputSchema?.required || [])].sort());
    const curReq = canonicalStringify([...(cur.inputSchema?.required || [])].sort());
    if (prevReq !== curReq) {
      findings.push({ rule: 'MCP_SCHEMA_CONTRACT_DRIFT', severity: 'MEDIUM', tool: cur.name, message: `Tool "${cur.name}" requiredness contract drifted after pinning` });
    }
  }
  return { ok: findings.length === 0, pass: findings.length === 0, findingsCount: findings.length, findings };
}

export function auditMcpOAuth(metadata) {
  if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata)) {
    throw new Error('metadata must be an object');
  }
  const findings = [];
  const prm = metadata.protected_resource_metadata || metadata.resource_metadata;
  const wwwAuth = String(metadata.www_authenticate || '');
  if (!prm && !/resource_metadata\s*=/.test(wwwAuth)) {
    findings.push({ rule: 'MCP_OAUTH_MISSING_PRM', severity: 'HIGH', message: 'Missing RFC 9728 Protected Resource Metadata (or WWW-Authenticate resource_metadata)' });
  }
  const pkce = Array.isArray(metadata.code_challenge_methods_supported) ? metadata.code_challenge_methods_supported : [];
  if (pkce.includes('plain')) {
    findings.push({ rule: 'MCP_OAUTH_PKCE_PLAIN', severity: 'HIGH', message: 'OAuth 2.1 forbids PKCE "plain" code_challenge_method; require S256 only' });
  }
  if (!pkce.includes('S256')) {
    findings.push({ rule: 'MCP_OAUTH_PKCE_MISSING_S256', severity: 'HIGH', message: 'OAuth 2.1 requires PKCE "S256" in code_challenge_methods_supported' });
  }
  if (metadata.resource_indicators_supported !== true) {
    findings.push({ rule: 'MCP_OAUTH_NO_RESOURCE_INDICATOR', severity: 'MEDIUM', message: 'Missing RFC 8707 resource_indicators_supported: true (cross-server token replay risk)' });
  }
  const issuer = String(metadata.issuer || '');
  if (issuer && /^http:\/\//i.test(issuer) && !/^http:\/\/(localhost|127\.0\.0\.1)(:|\/|$)/i.test(issuer)) {
    findings.push({ rule: 'MCP_OAUTH_INSECURE_ISSUER', severity: 'HIGH', message: `Cleartext http:// issuer "${issuer}" is insecure; require https://` });
  }
  return { ok: findings.length === 0, pass: findings.length === 0, findingsCount: findings.length, findings };
}
