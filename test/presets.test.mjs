import test from 'node:test';
import assert from 'node:assert/strict';
import { MCP_SERVER_PRESETS, generateClaudeDesktopConfig } from '../src/presets.mjs';
import { filterTools } from '../src/core.mjs';

test('MCP_SERVER_PRESETS contains 4 real server presets', () => {
  assert.equal(MCP_SERVER_PRESETS.length, 4);
  const ids = MCP_SERVER_PRESETS.map((p) => p.id);
  assert.deepEqual(ids, ['github', 'slack', 'postgres', 'filesystem']);
});

test('each preset tools array passes filterTools and saves tokens', () => {
  for (const preset of MCP_SERVER_PRESETS) {
    assert.ok(preset.tools.length >= 7, `${preset.id} has sufficient tools`);
    const res = filterTools(preset.tools, {
      allow: preset.defaultAllow,
      deny: preset.defaultDeny,
    });
    assert.ok(res.stats.keptTools > 0, `${preset.id} keeps at least 1 tool`);
    assert.ok(res.stats.blockedTools > 0, `${preset.id} blocks dangerous/unused tools`);
    assert.ok(res.stats.savedTokens > 0, `${preset.id} saves tokens`);
    assert.ok(res.stats.savedPct > 20, `${preset.id} saves at least 20% tokens`);
  }
});

test('generateClaudeDesktopConfig outputs valid Claude config JSON structure', () => {
  const config = generateClaudeDesktopConfig('github', {
    command: 'npx -y @modelcontextprotocol/server-github',
    allow: 'search_*,read_*',
    deny: 'delete_*',
  });

  assert.ok(config.mcpServers.github);
  assert.equal(config.mcpServers.github.command, 'npx');
  assert.deepEqual(config.mcpServers.github.args, [
    'mcp-trim',
    '--allow',
    '"search_*,read_*"',
    '--deny',
    '"delete_*"',
    '--',
    'npx',
    '-y',
    '@modelcontextprotocol/server-github',
  ]);
});
