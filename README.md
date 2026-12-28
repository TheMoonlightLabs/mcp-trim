# mcp-trim

Zero-config MCP stdio proxy & token-bloat auditor. Filter `tools/list` by allow/deny globs and cut LLM context overhead by up to 90%.

[![Live Playground](https://img.shields.io/badge/Live_Playground-app--mcp--trim.sorcora.com-0D9488?style=flat-square)](https://app-mcp-trim.sorcora.com)
[![Token Benchmark](https://img.shields.io/badge/Empirical_Benchmark-Sorcora_Press-0F172A?style=flat-square)](https://press.sorcora.com/articles/the-100-tool-trap-how-to-slash-mcp-token-bloat-by-90-percent-in-30-seconds)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg?style=flat-square)](LICENSE)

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

## Desktop Client Configuration (`claude_desktop_config.json`)

To use `mcp-trim` transparently with Claude Desktop, Cursor, or Cline, prefix your existing MCP command with `npx mcp-trim`:

```json
{
  "mcpServers": {
    "github": {
      "command": "npx",
      "args": [
        "-y",
        "mcp-trim",
        "--allow", "search_*,read_*,get_*,list_*",
        "--deny", "delete_*,admin_*",
        "--",
        "npx", "-y", "@modelcontextprotocol/server-github"
      ]
    }
  }
}
```

## Live Web Auditor & Playground
- **Interactive Web App**: [https://app-mcp-trim.sorcora.com](https://app-mcp-trim.sorcora.com) — Paste any `tools/list` payload or choose pre-built server presets (GitHub, Slack, Postgres, Filesystem) to measure instant per-tool token costs.
- **Ecosystem Quickstart Playbook**: [https://an-tara-agent-quickstarts.moonlightlabs.workers.dev](https://an-tara-agent-quickstarts.moonlightlabs.workers.dev) — Multi-tool interactive configuration builder.
- **Empirical Study**: [The 100-Tool Trap: How to Slash MCP Token Bloat by 54–90% in 30 Seconds](https://press.sorcora.com/articles/the-100-tool-trap-how-to-slash-mcp-token-bloat-by-90-percent-in-30-seconds) on Sorcora Press.
