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

export interface MemoryEntry {
  id: string;
  project_id: string;
  category: 'architecture' | 'business_rule' | 'coding' | 'server' | 'decision';
  information: string;
  source: string;
  verified_date: string;
  confidence: 'verified' | 'assumed' | 'pending';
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
