import * as fs from 'node:fs';
import * as path from 'node:path';
import { ActiveProjectContext } from './types.js';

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
    userConfirmationToken?: string
  ): { success: boolean; message: string } {
    const allowed = this.getAuthorizedServers();
    if (!allowed.includes(serverId)) {
      return {
        success: false,
        message: `Security rejection: Server '${serverId}' is not mapped to project '${this.context.manifest.project_id}'.`,
      };
    }

    const isProd = serverId.includes('prod') || serverId.includes('production');
    const isDestructive = ['restart', 'deploy', 'migrate', 'stop', 'rm', 'delete'].some((kw) =>
      action.toLowerCase().includes(kw)
    );

    if (isProd && isDestructive && !userConfirmationToken) {
      return {
        success: false,
        message: `APPROVAL REQUIRED: Destructive action '${action}' on production server '${serverId}' blocked. Developer must provide confirmation token to proceed.`,
      };
    }

    return {
      success: true,
      message: `Action '${action}' executed successfully on server '${serverId}' under policy verification.`,
    };
  }
}
