/**
 * Pi Extension: in-harness MCP tool-bloat auditor
 * Exposes 'mcp_trim_audit' tool to profile tool schemas and compute token savings.
 */
import { auditToolsPayload } from './core.mjs';

export default function (pi) {
  pi.registerTool({
    name: 'mcp_trim_audit',
    description: 'Audit an MCP tools payload to estimate token bloat and filter out unneeded or dangerous tools.',
    parameters: {
      type: 'object',
      properties: {
        payload: {
          type: 'object',
          description: 'The tools/list JSON payload or { tools: [...] } object to audit'
        },
        allow: {
          type: 'array',
          items: { type: 'string' },
          description: 'Optional glob patterns of tool names to keep (e.g. ["read_*", "get_*"])'
        },
        deny: {
          type: 'array',
          items: { type: 'string' },
          description: 'Optional glob patterns of tool names to drop (e.g. ["delete_*", "drop_*"])'
        }
      },
      required: ['payload']
    },
    async execute({ payload, allow = [], deny = [] }) {
      try {
        const report = auditToolsPayload(payload, { allow, deny });
        return { ok: true, report };
      } catch (err) {
        return { ok: false, error: err.message };
      }
    }
  });
}
