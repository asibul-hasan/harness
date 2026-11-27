export interface ProjectManifest {
  schema_version: string;
  project_id: string;
  name: string;
  description?: string;
  profile: 'office' | 'personal';
  repository: {
    remote_origin: string;
    default_branch: string;
    expected_git_email: string;
  };
  stack: {
    language: string;
    framework?: string;
    database?: string;
    runtime?: string;
  };
  commands: {
    install?: string;
    lint?: string;
    test: string;
    build?: string;
  };
  memory?: {
    local_path?: string;
    allow_auto_sync?: boolean;
  };
  servers?: {
    allowed_server_ids?: string[];
  };
}

export type MemoryCategory = 'architecture' | 'business_rule' | 'coding' | 'server' | 'decision';
export type MemoryConfidence = 'verified' | 'assumed' | 'pending';

export interface MemoryEntry {
  id: string;
  project_id: string;
  category: MemoryCategory;
  title?: string;
  summary?: string;
  information: string;
  source: string;
  verified_date: string;
  confidence: MemoryConfidence;
  file_path?: string;
}

export interface MemorySearchResult {
  id: string;
  project_id: string;
  category: MemoryCategory;
  title: string;
  summary: string;
  source: string;
  verified_date: string;
  confidence: MemoryConfidence;
  snippet?: string;
}

export interface PendingMemoryProposal {
  id: string;
  category: MemoryCategory;
  title: string;
  summary: string;
  information: string;
  source: string;
  confidence: MemoryConfidence;
  proposed_at: string;
}

export interface ActiveProjectContext {
  rootPath: string;
  manifest: ProjectManifest;
  activeGitEmail: string;
  activeGitName: string;
  remoteOrigin: string;
  isIdentityValid: boolean;
  isRemoteValid: boolean;
}

export interface ActionPlan {
  plan_id: string;
  project_id: string;
  title: string;
  target: string;
  why: string;
  how: string;
  commands: string[];
  risk_level: 'low' | 'medium' | 'high' | 'critical';
  rollback_plan: string;
  status: 'PENDING_APPROVAL' | 'APPROVED' | 'REJECTED' | 'EXECUTED';
  created_at: string;
  approved_at?: string;
  approved_by?: string;
  rejected_at?: string;
  rejection_reason?: string;
}

export interface VerificationCheck {
  index: number;
  id: string;
  label: string;
  status: 'pass' | 'warn' | 'fail';
  detail: string;
}

export interface VerificationReport {
  targetDir: string;
  gitRoot?: string;
  projectId?: string;
  profile?: 'office' | 'personal' | string;
  branch?: string;
  remoteOrigin?: string;
  activeGitEmail?: string;
  activeGitName?: string;
  expectedGitEmail?: string;
  passed: boolean;
  failCount: number;
  warnCount: number;
  checks: VerificationCheck[];
}
