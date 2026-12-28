---
name: mcp-trim
description: Zero-config MCP stdio proxy & token-bloat auditor. Filter tools/list by allow/deny globs and block disallowed tools/call.
---

# mcp-trim

## CLI Usage
- Proxy stdio MCP server: `mcp-trim --allow "read_*,search_*" -- <command> [args...]`
- Deny destructive tools: `mcp-trim --deny "*_delete,*_drop" -- <command> [args...]`
- Audit JSON payload: `mcp-trim --audit tools.json --allow "get_*"`

## HTTP Auditor API
- `POST /api/audit` — Audit MCP tools/list payload with `{ "payload": { "tools": [...] }, "allow": "read_*", "deny": "*_delete" }`
- `POST /api/mcp/oauth-audit` — Audit RFC 9728 Protected Resource Metadata & OAuth 2.1 authorization server discovery for PKCE downgrades and cleartext HTTP (sig-011)
- `POST /api/diff` — Key-order invariant MCP schema diff detecting sig-010 rug-pull mutations
- `POST /api/lint` — Static security linter detecting sig-008 (name collisions) and sig-009 (description poisoning)
- `POST /api/envelope` — Multi-source query envelope normalizer
- `GET /openapi.json` — Complete OpenAPI 3.1 specification
- `GET /health` — Service health check

