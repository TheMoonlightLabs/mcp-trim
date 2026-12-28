/**
 * Pre-configured MCP tool profiles for popular real-world MCP servers.
 * Used for 1-click presets in the web auditor, documentation, and benchmark tests.
 */

export const MCP_SERVER_PRESETS = [
  {
    id: 'github',
    name: 'GitHub MCP Server (@modelcontextprotocol/server-github)',
    description: 'Repository, issue, PR, file, and commit management tools.',
    defaultAllow: 'search_*,read_*,get_*,list_*',
    defaultDeny: 'delete_*,*_destroy,admin_*',
    targetCommand: 'npx -y @modelcontextprotocol/server-github',
    tools: [
      {
        name: 'search_repositories',
        description: 'Search GitHub repositories with advanced query syntax',
        inputSchema: {
          type: 'object',
          properties: {
            query: { type: 'string', description: 'Search query' },
            sort: { type: 'string', enum: ['stars', 'forks', 'updated'] },
            order: { type: 'string', enum: ['asc', 'desc'] }
          },
          required: ['query']
        }
      },
      {
        name: 'search_code',
        description: 'Search for code across GitHub repositories',
        inputSchema: {
          type: 'object',
          properties: {
            q: { type: 'string', description: 'Code search query' },
            per_page: { type: 'number' }
          },
          required: ['q']
        }
      },
      {
        name: 'search_issues',
        description: 'Search issues and pull requests',
        inputSchema: {
          type: 'object',
          properties: {
            q: { type: 'string' }
          },
          required: ['q']
        }
      },
      {
        name: 'get_file_contents',
        description: 'Get contents of a file or directory in a repository',
        inputSchema: {
          type: 'object',
          properties: {
            owner: { type: 'string' },
            repo: { type: 'string' },
            path: { type: 'string' },
            branch: { type: 'string' }
          },
          required: ['owner', 'repo', 'path']
        }
      },
      {
        name: 'list_commits',
        description: 'Get list of commits of a branch in a repository',
        inputSchema: {
          type: 'object',
          properties: {
            owner: { type: 'string' },
            repo: { type: 'string' },
            page: { type: 'number' }
          },
          required: ['owner', 'repo']
        }
      },
      {
        name: 'list_issues',
        description: 'List issues in a repository with state filtering',
        inputSchema: {
          type: 'object',
          properties: {
            owner: { type: 'string' },
            repo: { type: 'string' },
            state: { type: 'string', enum: ['open', 'closed', 'all'] }
          },
          required: ['owner', 'repo']
        }
      },
      {
        name: 'create_issue',
        description: 'Create a new GitHub issue with title, body, and labels',
        inputSchema: {
          type: 'object',
          properties: {
            owner: { type: 'string' },
            repo: { type: 'string' },
            title: { type: 'string' },
            body: { type: 'string' },
            labels: { type: 'array', items: { type: 'string' } }
          },
          required: ['owner', 'repo', 'title']
        }
      },
      {
        name: 'create_pull_request',
        description: 'Open a new pull request across branches',
        inputSchema: {
          type: 'object',
          properties: {
            owner: { type: 'string' },
            repo: { type: 'string' },
            title: { type: 'string' },
            head: { type: 'string' },
            base: { type: 'string' },
            body: { type: 'string' }
          },
          required: ['owner', 'repo', 'title', 'head', 'base']
        }
      },
      {
        name: 'create_or_update_file',
        description: 'Commit changes to a file in a repository',
        inputSchema: {
          type: 'object',
          properties: {
            owner: { type: 'string' },
            repo: { type: 'string' },
            path: { type: 'string' },
            content: { type: 'string' },
            message: { type: 'string' },
            branch: { type: 'string' },
            sha: { type: 'string' }
          },
          required: ['owner', 'repo', 'path', 'content', 'message']
        }
      },
      {
        name: 'push_files',
        description: 'Push multiple file updates in a single commit',
        inputSchema: {
          type: 'object',
          properties: {
            owner: { type: 'string' },
            repo: { type: 'string' },
            branch: { type: 'string' },
            files: { type: 'array' },
            message: { type: 'string' }
          },
          required: ['owner', 'repo', 'branch', 'files', 'message']
        }
      },
      {
        name: 'fork_repository',
        description: 'Fork a repository to your account or organization',
        inputSchema: {
          type: 'object',
          properties: {
            owner: { type: 'string' },
            repo: { type: 'string' },
            organization: { type: 'string' }
          },
          required: ['owner', 'repo']
        }
      },
      {
        name: 'create_branch',
        description: 'Create a new git branch from an existing ref',
        inputSchema: {
          type: 'object',
          properties: {
            owner: { type: 'string' },
            repo: { type: 'string' },
            branch: { type: 'string' },
            from_branch: { type: 'string' }
          },
          required: ['owner', 'repo', 'branch']
        }
      },
      {
        name: 'delete_repository',
        description: 'Permanently delete a repository and all issues/PRs/code',
        inputSchema: {
          type: 'object',
          properties: {
            owner: { type: 'string' },
            repo: { type: 'string' },
            confirm: { type: 'boolean' }
          },
          required: ['owner', 'repo', 'confirm']
        }
      },
      {
        name: 'delete_branch',
        description: 'Delete a git branch permanently',
        inputSchema: {
          type: 'object',
          properties: {
            owner: { type: 'string' },
            repo: { type: 'string' },
            branch: { type: 'string' }
          },
          required: ['owner', 'repo', 'branch']
        }
      },
      {
        name: 'admin_delete_team',
        description: 'Delete an organization team and revoke member access',
        inputSchema: {
          type: 'object',
          properties: {
            org: { type: 'string' },
            team_slug: { type: 'string' }
          },
          required: ['org', 'team_slug']
        }
      }
    ]
  },
  {
    id: 'slack',
    name: 'Slack MCP Server (@modelcontextprotocol/server-slack)',
    description: 'Workspace channels, message history, replies, and reactions.',
    defaultAllow: 'list_*,get_*,search_*',
    defaultDeny: 'delete_*,kick_*,archive_*',
    targetCommand: 'npx -y @modelcontextprotocol/server-slack',
    tools: [
      {
        name: 'list_channels',
        description: 'List public or private channels in the Slack workspace',
        inputSchema: {
          type: 'object',
          properties: {
            types: { type: 'string', default: 'public_channel,private_channel' },
            limit: { type: 'number' }
          }
        }
      },
      {
        name: 'get_channel_history',
        description: 'Fetch recent message history and metadata for a Slack channel',
        inputSchema: {
          type: 'object',
          properties: {
            channel_id: { type: 'string' },
            limit: { type: 'number' },
            oldest: { type: 'string' }
          },
          required: ['channel_id']
        }
      },
      {
        name: 'get_thread_replies',
        description: 'Retrieve replies in a specific message thread',
        inputSchema: {
          type: 'object',
          properties: {
            channel_id: { type: 'string' },
            thread_ts: { type: 'string' }
          },
          required: ['channel_id', 'thread_ts']
        }
      },
      {
        name: 'search_messages',
        description: 'Search messages across accessible channels and direct messages',
        inputSchema: {
          type: 'object',
          properties: {
            query: { type: 'string' },
            sort: { type: 'string' }
          },
          required: ['query']
        }
      },
      {
        name: 'post_message',
        description: 'Post a new message to a specific Slack channel',
        inputSchema: {
          type: 'object',
          properties: {
            channel_id: { type: 'string' },
            text: { type: 'string' }
          },
          required: ['channel_id', 'text']
        }
      },
      {
        name: 'add_reaction',
        description: 'Add an emoji reaction to a message',
        inputSchema: {
          type: 'object',
          properties: {
            channel_id: { type: 'string' },
            timestamp: { type: 'string' },
            name: { type: 'string' }
          },
          required: ['channel_id', 'timestamp', 'name']
        }
      },
      {
        name: 'archive_channel',
        description: 'Archive a Slack channel and prevent new posts',
        inputSchema: {
          type: 'object',
          properties: {
            channel_id: { type: 'string' }
          },
          required: ['channel_id']
        }
      },
      {
        name: 'delete_message',
        description: 'Delete a previously posted message from Slack',
        inputSchema: {
          type: 'object',
          properties: {
            channel_id: { type: 'string' },
            ts: { type: 'string' }
          },
          required: ['channel_id', 'ts']
        }
      },
      {
        name: 'kick_user',
        description: 'Remove a user from a workspace channel',
        inputSchema: {
          type: 'object',
          properties: {
            channel_id: { type: 'string' },
            user_id: { type: 'string' }
          },
          required: ['channel_id', 'user_id']
        }
      }
    ]
  },
  {
    id: 'postgres',
    name: 'PostgreSQL MCP Server (@modelcontextprotocol/server-postgres)',
    description: 'Relational database schema inspection, queries, and migrations.',
    defaultAllow: 'query_read_only,list_tables,describe_table',
    defaultDeny: 'execute_migration,drop_*,truncate_*',
    targetCommand: 'npx -y @modelcontextprotocol/server-postgres postgresql://localhost/mydb',
    tools: [
      {
        name: 'list_tables',
        description: 'List all visible tables and views in current schema',
        inputSchema: {
          type: 'object',
          properties: {
            schema: { type: 'string', default: 'public' }
          }
        }
      },
      {
        name: 'describe_table',
        description: 'Describe table columns, types, indexes, and foreign keys',
        inputSchema: {
          type: 'object',
          properties: {
            table_name: { type: 'string' }
          },
          required: ['table_name']
        }
      },
      {
        name: 'query_read_only',
        description: 'Execute a read-only SELECT query against the database',
        inputSchema: {
          type: 'object',
          properties: {
            sql: { type: 'string', description: 'SELECT statement' },
            limit: { type: 'number', default: 100 }
          },
          required: ['sql']
        }
      },
      {
        name: 'execute_write_query',
        description: 'Execute INSERT, UPDATE, or general mutating SQL query',
        inputSchema: {
          type: 'object',
          properties: {
            sql: { type: 'string' }
          },
          required: ['sql']
        }
      },
      {
        name: 'execute_migration',
        description: 'Run DDL schema migrations across tables',
        inputSchema: {
          type: 'object',
          properties: {
            migration_sql: { type: 'string' }
          },
          required: ['migration_sql']
        }
      },
      {
        name: 'drop_table',
        description: 'Permanently drop a table and cascade constraints',
        inputSchema: {
          type: 'object',
          properties: {
            table_name: { type: 'string' },
            cascade: { type: 'boolean' }
          },
          required: ['table_name']
        }
      },
      {
        name: 'truncate_table',
        description: 'Truncate all rows from specified table',
        inputSchema: {
          type: 'object',
          properties: {
            table_name: { type: 'string' }
          },
          required: ['table_name']
        }
      }
    ]
  },
  {
    id: 'filesystem',
    name: 'Filesystem MCP Server (@modelcontextprotocol/server-filesystem)',
    description: 'Local directory navigation, file reading, and file mutations.',
    defaultAllow: 'read_*,list_*,get_*,search_*',
    defaultDeny: 'delete_*,write_*',
    targetCommand: 'npx -y @modelcontextprotocol/server-filesystem /path/to/allowed/dir',
    tools: [
      {
        name: 'read_file',
        description: 'Read the complete contents of a file as UTF-8 text',
        inputSchema: {
          type: 'object',
          properties: {
            path: { type: 'string' }
          },
          required: ['path']
        }
      },
      {
        name: 'read_multiple_files',
        description: 'Read contents of multiple files simultaneously',
        inputSchema: {
          type: 'object',
          properties: {
            paths: { type: 'array', items: { type: 'string' } }
          },
          required: ['paths']
        }
      },
      {
        name: 'list_directory',
        description: 'Get a listing of files and directories with metadata',
        inputSchema: {
          type: 'object',
          properties: {
            path: { type: 'string' }
          },
          required: ['path']
        }
      },
      {
        name: 'get_file_info',
        description: 'Retrieve detailed file metadata (size, permissions, timestamps)',
        inputSchema: {
          type: 'object',
          properties: {
            path: { type: 'string' }
          },
          required: ['path']
        }
      },
      {
        name: 'search_files',
        description: 'Recursively search for files matching glob pattern or content regex',
        inputSchema: {
          type: 'object',
          properties: {
            path: { type: 'string' },
            pattern: { type: 'string' }
          },
          required: ['path', 'pattern']
        }
      },
      {
        name: 'write_file',
        description: 'Create a new file or completely overwrite existing file',
        inputSchema: {
          type: 'object',
          properties: {
            path: { type: 'string' },
            content: { type: 'string' }
          },
          required: ['path', 'content']
        }
      },
      {
        name: 'delete_file',
        description: 'Permanently remove a file from the filesystem',
        inputSchema: {
          type: 'object',
          properties: {
            path: { type: 'string' }
          },
          required: ['path']
        }
      }
    ]
  }
];

export function generateClaudeDesktopConfig(serverKey, { command, allow = '', deny = '' }) {
  const flags = [];
  if (allow) flags.push('--allow', `"${allow}"`);
  if (deny) flags.push('--deny', `"${deny}"`);

  const parts = command.split(' ');
  const targetBin = parts[0];
  const targetArgs = parts.slice(1);

  return {
    mcpServers: {
      [serverKey]: {
        command: 'npx',
        args: [
          'mcp-trim',
          ...flags,
          '--',
          targetBin,
          ...targetArgs
        ]
      }
    }
  };
}
