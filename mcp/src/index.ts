#!/usr/bin/env node
import * as fs from 'node:fs';
import * as path from 'node:path';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import { ProjectResolver } from './project-resolver.js';
import { MemoryService } from './memory-service.js';
import { ServerService } from './server-service.js';
import { ApprovalService } from './approval-service.js';

const server = new McpServer({
  name: 'agent-workspace-mcp',
  version: '1.1.0',
});

const resolver = new ProjectResolver();

function getServices() {
  const context = resolver.resolve();
  const memory = new MemoryService(context);
  const serverService = new ServerService(context);
  const approvalService = new ApprovalService(context);
  return { context, memory, serverService, approvalService };
}

// 1. get_active_project
server.tool(
  'get_active_project',
  'Identify the active project repository, identity manifest, and boundary verification state',
  {},
  async () => {
    try {
      const { context } = getServices();
      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify(
              {
                project_id: context.manifest.project_id,
                name: context.manifest.name,
                profile: context.manifest.profile,
                rootPath: context.rootPath,
                activeGitEmail: context.activeGitEmail,
                expectedGitEmail: context.manifest.repository.expected_git_email,
                isIdentityValid: context.isIdentityValid,
                remoteOrigin: context.remoteOrigin,
                isRemoteValid: context.isRemoteValid,
              },
              null,
              2
            ),
          },
        ],
      };
    } catch (err: any) {
      return {
        content: [{ type: 'text', text: `Error resolving active project: ${err.message}` }],
        isError: true,
      };
    }
  }
);

// 2. get_project_context
server.tool(
  'get_project_context',
  'Load technical architecture, domain context, and stack configuration for the active project',
  {},
  async () => {
    try {
      const { context } = getServices();
      const contextFilePath = path.join(context.rootPath, '.agent', 'CONTEXT.md');
      let documentation = 'No .agent/CONTEXT.md found.';
      if (fs.existsSync(contextFilePath)) {
        documentation = fs.readFileSync(contextFilePath, 'utf-8');
      }

      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify(
              {
                project_id: context.manifest.project_id,
                stack: context.manifest.stack,
                commands: context.manifest.commands,
                documentation,
              },
              null,
              2
            ),
          },
        ],
      };
    } catch (err: any) {
      return {
        content: [{ type: 'text', text: `Error loading project context: ${err.message}` }],
        isError: true,
      };
    }
  }
);

// 3. search_project_memory
server.tool(
  'search_project_memory',
  'Search only the active project memory namespace for verified facts, patterns, and rules',
  {
    query: z.string().describe('Search terms or topic to find in project memory'),
    category: z
      .enum(['architecture', 'business_rule', 'coding', 'server', 'decision'])
      .optional()
      .describe('Optional category filter'),
  },
  async ({ query, category }) => {
    try {
      const { memory } = getServices();
      const entries = memory.searchMemory(query, category);
      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify({ count: entries.length, entries }, null, 2),
          },
        ],
      };
    } catch (err: any) {
      return {
        content: [{ type: 'text', text: `Error searching project memory: ${err.message}` }],
        isError: true,
      };
    }
  }
);

// 4. save_project_memory
server.tool(
  'save_project_memory',
  'Save an approved knowledge entry into the active project memory namespace',
  {
    id: z.string().describe('Slug identifier for the entry (e.g. auth-token-refresh)'),
    category: z.enum(['architecture', 'business_rule', 'coding', 'server', 'decision']),
    information: z.string().describe('The verified knowledge or rule'),
    source: z.string().describe('File path, commit SHA, or documentation citation'),
    confidence: z.enum(['verified', 'assumed', 'pending']).default('verified'),
  },
  async ({ id, category, information, source, confidence }) => {
    try {
      const { context, memory } = getServices();
      const result = memory.saveMemory({
        id,
        project_id: context.manifest.project_id,
        category,
        information,
        source,
        verified_date: new Date().toISOString().split('T')[0],
        confidence,
      });

      return {
        content: [{ type: 'text', text: result }],
      };
    } catch (err: any) {
      return {
        content: [{ type: 'text', text: `Error saving project memory: ${err.message}` }],
        isError: true,
      };
    }
  }
);

// 5. get_project_rules
server.tool(
  'get_project_rules',
  'Load project-specific development instructions and Architecture Decision Records',
  {},
  async () => {
    try {
      const { context } = getServices();
      const agentsMdPath = path.join(context.rootPath, 'AGENTS.md');
      const decisionsPath = path.join(context.rootPath, '.agent', 'DECISIONS.md');

      const agentsRules = fs.existsSync(agentsMdPath)
        ? fs.readFileSync(agentsMdPath, 'utf-8')
        : 'No root AGENTS.md found.';
      const decisions = fs.existsSync(decisionsPath)
        ? fs.readFileSync(decisionsPath, 'utf-8')
        : 'No .agent/DECISIONS.md found.';

      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify(
              {
                project_id: context.manifest.project_id,
                agents_rules: agentsRules,
                architectural_decisions: decisions,
              },
              null,
              2
            ),
          },
        ],
      };
    } catch (err: any) {
      return {
        content: [{ type: 'text', text: `Error loading project rules: ${err.message}` }],
        isError: true,
      };
    }
  }
);

// 6. get_git_identity
server.tool(
  'get_git_identity',
  'Verify active Git identity (user.name and user.email) against the expected project profile',
  {},
  async () => {
    try {
      const { context } = getServices();
      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify(
              {
                active_user: context.activeGitName,
                active_email: context.activeGitEmail,
                expected_email: context.manifest.repository.expected_git_email,
                profile: context.manifest.profile,
                valid: context.isIdentityValid,
              },
              null,
              2
            ),
          },
        ],
      };
    } catch (err: any) {
      return {
        content: [{ type: 'text', text: `Error checking Git identity: ${err.message}` }],
        isError: true,
      };
    }
  }
);

// 7. verify_github_remote
server.tool(
  'verify_github_remote',
  'Verify repository origin remote and check for cross-profile contamination',
  {},
  async () => {
    try {
      const { context } = getServices();
      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify(
              {
                remote_origin: context.remoteOrigin,
                profile: context.manifest.profile,
                valid: context.isRemoteValid,
                message: context.isRemoteValid
                  ? 'Remote origin is compliant with profile rules.'
                  : 'CRITICAL WARNING: Remote origin conflicts with project profile!',
              },
              null,
              2
            ),
          },
        ],
      };
    } catch (err: any) {
      return {
        content: [{ type: 'text', text: `Error checking remote origin: ${err.message}` }],
        isError: true,
      };
    }
  }
);

// 8. get_project_servers
server.tool(
  'get_project_servers',
  'List authorized servers and environments mapped to the active project',
  {},
  async () => {
    try {
      const { context, serverService } = getServices();
      const servers = serverService.getAuthorizedServers();
      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify(
              {
                project_id: context.manifest.project_id,
                authorized_servers: servers,
              },
              null,
              2
            ),
          },
        ],
      };
    } catch (err: any) {
      return {
        content: [{ type: 'text', text: `Error loading servers: ${err.message}` }],
        isError: true,
      };
    }
  }
);

// 9. get_server_status
server.tool(
  'get_server_status',
  'Inspect health status and operational policy for an authorized server',
  {
    serverId: z.string().describe('The identifier of the server to inspect'),
  },
  async ({ serverId }) => {
    try {
      const { serverService } = getServices();
      const status = serverService.getServerStatus(serverId);
      return {
        content: [{ type: 'text', text: JSON.stringify(status, null, 2) }],
      };
    } catch (err: any) {
      return {
        content: [{ type: 'text', text: `Error checking server status: ${err.message}` }],
        isError: true,
      };
    }
  }
);

// 10. propose_action_plan (NEW: Mandatory Planning Step)
server.tool(
  'propose_action_plan',
  'Formulate and register a structured execution plan with Why and How justification before performing state-changing tasks',
  {
    title: z.string().describe('Short descriptive title of the task (e.g. Tune swappiness and flush swap)'),
    target: z.string().describe('The target system, file, or server (e.g. server:68, repo:aidly)'),
    why: z.string().describe('Clear justification explaining why this change is necessary and beneficial'),
    how: z.string().describe('Step-by-step procedure detailing how the changes will be carried out'),
    commands: z.array(z.string()).describe('Exact list of shell commands or modifications to be executed'),
    risk_level: z.enum(['low', 'medium', 'high', 'critical']).describe('Assessed operational risk level'),
    rollback_plan: z.string().describe('Concrete steps and commands to undo the change if issues arise'),
  },
  async (params) => {
    try {
      const { approvalService } = getServices();
      const plan = approvalService.proposePlan(params);
      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify(
              {
                message: 'Action plan registered. Present this plan (Why and How) to the user and obtain explicit approval before execution.',
                plan,
              },
              null,
              2
            ),
          },
        ],
      };
    } catch (err: any) {
      return {
        content: [{ type: 'text', text: `Error proposing action plan: ${err.message}` }],
        isError: true,
      };
    }
  }
);

// 11. get_pending_plans (NEW: List Plans Awaiting Approval)
server.tool(
  'get_pending_plans',
  'Retrieve all proposed action plans that are currently awaiting user approval',
  {},
  async () => {
    try {
      const { approvalService } = getServices();
      const plans = approvalService.listPendingPlans();
      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify({ count: plans.length, pending_plans: plans }, null, 2),
          },
        ],
      };
    } catch (err: any) {
      return {
        content: [{ type: 'text', text: `Error listing pending plans: ${err.message}` }],
        isError: true,
      };
    }
  }
);

// 12. record_user_approval (NEW: Record Human Approval)
server.tool(
  'record_user_approval',
  'Record explicit user approval for a proposed action plan after the human approves',
  {
    planId: z.string().describe('The plan ID to approve (e.g. PLAN-20261116-ABCD)'),
    approver: z.string().default('user').describe('Identity or confirmation of approver'),
  },
  async ({ planId, approver }) => {
    try {
      const { approvalService } = getServices();
      const approvedPlan = approvalService.approvePlan(planId, approver);
      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify(
              {
                message: `Plan '${planId}' is now APPROVED. Execution of actions under this plan is now permitted.`,
                plan: approvedPlan,
              },
              null,
              2
            ),
          },
        ],
      };
    } catch (err: any) {
      return {
        content: [{ type: 'text', text: `Error recording approval: ${err.message}` }],
        isError: true,
      };
    }
  }
);

// 13. execute_approved_action (Updated with Plan Approval Enforcement)
server.tool(
  'execute_approved_action',
  'Execute a verified server action with mandatory human-in-the-loop plan approval gating',
  {
    serverId: z.string().describe('Target server identifier'),
    action: z.string().describe('Action to execute (e.g. restart_container, sysctl_swappiness)'),
    planId: z.string().optional().describe('The approved plan ID authorizing this action'),
    userConfirmationToken: z
      .string()
      .optional()
      .describe('Human approval token for destructive actions on production'),
  },
  async ({ serverId, action, planId, userConfirmationToken }) => {
    try {
      const { serverService, approvalService } = getServices();
      const result = serverService.executeAction(
        serverId,
        action,
        planId,
        userConfirmationToken,
        approvalService
      );
      return {
        content: [{ type: 'text', text: JSON.stringify(result, null, 2) }],
      };
    } catch (err: any) {
      return {
        content: [{ type: 'text', text: `Error executing server action: ${err.message}` }],
        isError: true,
      };
    }
  }
);

async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch((err) => {
  console.error('Fatal MCP Server Error:', err);
  process.exit(1);
});
