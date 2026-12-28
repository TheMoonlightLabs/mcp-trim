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
