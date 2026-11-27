import * as fs from 'node:fs';
import * as path from 'node:path';
import { ActiveProjectContext, ActionPlan } from './types.js';

export class ApprovalService {
  constructor(private context: ActiveProjectContext) {}

  private getPlansDir(): string {
    const dir = path.join(this.context.rootPath, '.agent', 'plans');
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    return dir;
  }

  public proposePlan(params: {
    title: string;
    target: string;
    why: string;
    how: string;
    commands: string[];
    risk_level: ActionPlan['risk_level'];
    rollback_plan: string;
  }): ActionPlan {
    const randomHex = Math.random().toString(16).substring(2, 6).toUpperCase();
    const dateStr = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    const plan_id = `PLAN-${dateStr}-${randomHex}`;

    const plan: ActionPlan = {
      plan_id,
      project_id: this.context.manifest.project_id,
      title: params.title,
      target: params.target,
      why: params.why,
      how: params.how,
      commands: params.commands,
      risk_level: params.risk_level,
      rollback_plan: params.rollback_plan,
      status: 'PENDING_APPROVAL',
      created_at: new Date().toISOString(),
    };

    const filePath = path.join(this.getPlansDir(), `${plan_id}.json`);
    fs.writeFileSync(filePath, JSON.stringify(plan, null, 2), 'utf-8');
    return plan;
  }

  public getPlan(planId: string): ActionPlan | null {
    const filePath = path.join(this.getPlansDir(), `${planId}.json`);
    if (!fs.existsSync(filePath)) {
      return null;
    }
    try {
      return JSON.parse(fs.readFileSync(filePath, 'utf-8')) as ActionPlan;
    } catch {
      return null;
    }
  }

  public listAllPlans(): ActionPlan[] {
    const dir = this.getPlansDir();
    const files = fs.readdirSync(dir).filter((f) => f.endsWith('.json'));
    const plans: ActionPlan[] = [];

    for (const f of files) {
      try {
        plans.push(JSON.parse(fs.readFileSync(path.join(dir, f), 'utf-8')) as ActionPlan);
      } catch {}
    }
    return plans.sort((a, b) => b.created_at.localeCompare(a.created_at));
  }

  public listPendingPlans(): ActionPlan[] {
    return this.listAllPlans().filter((p) => p.status === 'PENDING_APPROVAL');
  }

  public approvePlan(planId: string, approver: string = 'human_developer'): ActionPlan {
    const plan = this.getPlan(planId);
    if (!plan) {
      throw new Error(`Plan '${planId}' does not exist.`);
    }

    plan.status = 'APPROVED';
    plan.approved_at = new Date().toISOString();
    plan.approved_by = approver;

    const filePath = path.join(this.getPlansDir(), `${planId}.json`);
    fs.writeFileSync(filePath, JSON.stringify(plan, null, 2), 'utf-8');
    return plan;
  }

  public rejectPlan(planId: string, reason: string = 'Denied by developer'): ActionPlan {
    const plan = this.getPlan(planId);
    if (!plan) {
      throw new Error(`Plan '${planId}' does not exist.`);
    }

    plan.status = 'REJECTED';
    plan.rejected_at = new Date().toISOString();
    plan.rejection_reason = reason;

    const filePath = path.join(this.getPlansDir(), `${planId}.json`);
    fs.writeFileSync(filePath, JSON.stringify(plan, null, 2), 'utf-8');
    return plan;
  }

  public markExecuted(planId: string): void {
    const plan = this.getPlan(planId);
    if (plan) {
      plan.status = 'EXECUTED';
      const filePath = path.join(this.getPlansDir(), `${planId}.json`);
      fs.writeFileSync(filePath, JSON.stringify(plan, null, 2), 'utf-8');
    }
  }
}
