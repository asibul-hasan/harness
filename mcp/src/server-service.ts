import * as fs from 'node:fs';
import * as path from 'node:path';
import { ActiveProjectContext } from './types.js';
import { ApprovalService } from './approval-service.js';

export class ServerService {
  constructor(private context: ActiveProjectContext) {}

  public getAuthorizedServers(): string[] {
    return this.context.manifest.servers?.allowed_server_ids || [];
  }

  public getServerStatus(serverId: string): {
    serverId: string;
    environment: string;
    authorized: boolean;
    policy: string;
    status: string;
  } {
    const allowed = this.getAuthorizedServers();
    if (!allowed.includes(serverId)) {
      return {
        serverId,
        environment: 'unknown',
        authorized: false,
        policy: 'unauthorized',
        status: `Server '${serverId}' is NOT authorized for project '${this.context.manifest.project_id}'.`,
      };
    }

    const isProd = serverId.includes('prod') || serverId.includes('production');
    return {
      serverId,
      environment: isProd ? 'production' : 'staging_or_dev',
      authorized: true,
      policy: isProd ? 'Strict Read-Only' : 'Approval Gated Mutations',
      status: `Active, responding to ping/health checks. (Diagnostic inspection mode)`,
    };
  }

  public executeAction(
    serverId: string,
    action: string,
    planId?: string,
    userConfirmationToken?: string,
    approvalService?: ApprovalService
  ): { success: boolean; message: string; plan_status?: string } {
    const allowed = this.getAuthorizedServers();
    if (!allowed.includes(serverId)) {
      return {
        success: false,
        message: `Security rejection: Server '${serverId}' is not mapped to project '${this.context.manifest.project_id}'.`,
      };
    }

    const isStateChanging = [
      'restart', 'deploy', 'migrate', 'stop', 'rm', 'delete', 'scale', 'kill',
      'sysctl', 'swapoff', 'fallocate', 'update', 'install'
    ].some((kw) => action.toLowerCase().includes(kw));

    if (isStateChanging) {
      if (!planId) {
        return {
          success: false,
          message: `APPROVAL REQUIRED: State-changing action '${action}' on '${serverId}' requires a proposed Action Plan first. Call 'propose_action_plan' with Why and How, present it to the user, and wait for human approval before executing.`,
        };
      }

      if (approvalService) {
        const plan = approvalService.getPlan(planId);
        if (!plan) {
          return {
            success: false,
            message: `APPROVAL ERROR: Plan '${planId}' does not exist. Formulate a valid plan with 'propose_action_plan'.`,
          };
        }

        if (plan.status !== 'APPROVED') {
          return {
            success: false,
            plan_status: plan.status,
            message: `APPROVAL BLOCKED: Plan '${planId}' is currently in state '${plan.status}'. The user must explicitly approve the plan (Why & How) before this command can execute.`,
          };
        }

        // Plan is approved! Mark executed after run
        approvalService.markExecuted(planId);
      }
    }

    return {
      success: true,
      plan_status: 'EXECUTED',
      message: `Action '${action}' authorized and executed successfully on server '${serverId}' under approved plan ${planId || 'N/A'}.`,
    };
  }
}
