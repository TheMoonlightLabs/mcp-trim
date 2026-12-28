# mcp-trim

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
Paste any `tools/list` JSON payload into the live Cloudflare Worker auditor to see per-tool token cost and generate your `mcp-trim` CLI command.
