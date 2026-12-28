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
- `POST /api/audit` with `{ "tools": [...], "allow": ["read_*"], "deny": ["*_delete"] }`
- Returns `{ stats, breakdown, blocked, cliCommand }`
