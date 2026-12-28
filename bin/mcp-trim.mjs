#!/usr/bin/env node
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { auditToolsPayload, filterTools, isToolAllowed, parseCsvPatterns } from '../src/core.mjs';

function printHelp() {
  console.error(`mcp-trim v0.1.0 — Zero-config MCP stdio proxy & token-bloat auditor

Usage:
  mcp-trim [--allow <globs>] [--deny <globs>] -- <command> [args...]
  mcp-trim --audit <tools.json> [--allow <globs>] [--deny <globs>]

Examples:
  mcp-trim --allow "read_*,search_*" -- npx -y @modelcontextprotocol/server-github
  mcp-trim --deny "*_delete,*_drop" -- python3 my_mcp_server.py
  mcp-trim --audit tools_list.json --allow "get_*,list_*"
`);
}

function parseArgs(argv) {
  const sepIdx = argv.indexOf('--');
  const ownArgs = sepIdx === -1 ? argv : argv.slice(0, sepIdx);
  const cmdArgs = sepIdx === -1 ? [] : argv.slice(sepIdx + 1);

  let allow = [];
  let deny = [];
  let auditFile = null;
  let help = false;

  for (let i = 0; i < ownArgs.length; i++) {
    const arg = ownArgs[i];
    if (arg === '-h' || arg === '--help') {
      help = true;
    } else if (arg === '--allow' && ownArgs[i + 1]) {
      allow = allow.concat(parseCsvPatterns(ownArgs[++i]));
    } else if (arg.startsWith('--allow=')) {
      allow = allow.concat(parseCsvPatterns(arg.slice(8)));
    } else if (arg === '--deny' && ownArgs[i + 1]) {
      deny = deny.concat(parseCsvPatterns(ownArgs[++i]));
    } else if (arg.startsWith('--deny=')) {
      deny = deny.concat(parseCsvPatterns(arg.slice(7)));
    } else if (arg === '--audit' && ownArgs[i + 1]) {
      auditFile = ownArgs[++i];
    }
  }

  return { allow, deny, auditFile, cmdArgs, help };
}

const { allow, deny, auditFile, cmdArgs, help } = parseArgs(process.argv.slice(2));

if (help || (!auditFile && cmdArgs.length === 0)) {
  printHelp();
  process.exit(help ? 0 : 1);
}

if (auditFile) {
  try {
    const raw = JSON.parse(readFileSync(auditFile, 'utf8'));
    const report = auditToolsPayload(raw, { allow, deny });
    console.log(JSON.stringify(report, null, 2));
    process.exit(0);
  } catch (err) {
    console.error(`Audit error: ${err.message}`);
    process.exit(1);
  }
}

// Stdio MCP Proxy Mode
const [cmd, ...args] = cmdArgs;
const child = spawn(cmd, args, { stdio: ['pipe', 'pipe', 'inherit'] });

const pendingMethods = new Map(); // id -> method

const clientRl = createInterface({ input: process.stdin, crlfDelay: Infinity });
clientRl.on('line', (line) => {
  if (!line.trim()) return;
  try {
    const msg = JSON.parse(line);
    if (msg.id !== undefined && msg.method) {
      pendingMethods.set(msg.id, msg.method);
    }
    if (msg.method === 'tools/call' && msg.params?.name) {
      if (!isToolAllowed(msg.params.name, { allow, deny })) {
        const errResp = {
          jsonrpc: '2.0',
          id: msg.id ?? null,
          error: {
            code: -32602,
            message: `Tool "${msg.params.name}" is blocked by mcp-trim policy`,
          },
        };
        process.stdout.write(JSON.stringify(errResp) + '\n');
        pendingMethods.delete(msg.id);
        return;
      }
    }
  } catch {
    // Forward raw non-JSON lines untouched
  }
  child.stdin.write(line + '\n');
});

const serverRl = createInterface({ input: child.stdout, crlfDelay: Infinity });
serverRl.on('line', (line) => {
  if (!line.trim()) return;
  try {
    const msg = JSON.parse(line);
    const reqMethod = msg.id !== undefined ? pendingMethods.get(msg.id) : null;
    if (msg.id !== undefined) pendingMethods.delete(msg.id);

    if (reqMethod === 'tools/list' && msg.result && Array.isArray(msg.result.tools)) {
      const { kept } = filterTools(msg.result.tools, { allow, deny });
      msg.result.tools = kept.map(({ _tokens, ...rest }) => rest);
      process.stdout.write(JSON.stringify(msg) + '\n');
      return;
    }
  } catch {
    // Forward raw lines untouched
  }
  process.stdout.write(line + '\n');
});

child.on('exit', (code) => {
  process.exit(code ?? 0);
});
