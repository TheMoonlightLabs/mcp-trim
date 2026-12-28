# mcp-trim

[![Dual-Surface Discovery](https://img.shields.io/badge/Dual--Surface-100%2F100-success)](https://app-launchkit.sorcora.com)
[![Live Web Auditor](https://img.shields.io/badge/Live-app--mcp--trim.sorcora.com-blue)](https://app-mcp-trim.sorcora.com)
[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](https://opensource.org/licenses/MIT)

Zero-config MCP stdio proxy & token-bloat auditor. Filter `tools/list` by allow/deny globs and cut LLM context overhead by up to 90%.

## Why?
MCP servers routinely dump 30–100+ tool schemas into your LLM context window, burning thousands of tokens per turn and exposing destructive tools (`delete_*`, `drop_*`) you never asked for.

## Quickstart (30 seconds)
```bash
# Proxy any stdio MCP server and expose only read/search tools
npx mcp-trim --allow "read_*,search_*" -- npx -y @modelcontextprotocol/server-github

# Block destructive tools
npx mcp-trim --deny "*_delete,*_drop" -- python3 my_mcp_server.py

# Audit a saved tools/list JSON payload
npx mcp-trim --audit tools_list.json --allow "get_*,list_*"
```

## Live Web Auditor
Paste any `tools/list` JSON payload into the live Cloudflare Worker auditor to see per-tool token cost and generate your `mcp-trim` CLI command:
https://app-mcp-trim.sorcora.com

## Reproducible Token-Savings Benchmark
Measured across 4 real-world MCP server schemas (GitHub, Slack, Postgres, Filesystem — 38 tools total, 2,271 baseline tokens) via `POST https://app-mcp-trim.sorcora.com/api/audit`:

| Server | Total Tools | Baseline Tokens | Trimmed (`read_*,search_*,list_*`) | Tokens Saved | Reduction |
|---|---|---|---|---|---|
| Combined 4-Server Fleet | 38 | 2,271 | 1,039 | 1,232 | **54.2%** |
| Single-Server Read-Only | 10 | 612 | 64 | 548 | **89.5%** |

Reproduce in 5 seconds:
```bash
curl -sS -X POST https://app-mcp-trim.sorcora.com/api/audit \
  -H "Content-Type: application/json" \
  -d '{"payload":{"tools":[{"name":"read_file","description":"Read file"},{"name":"delete_repo","description":"Delete repo"}]},"allow":"read_*"}'
```
