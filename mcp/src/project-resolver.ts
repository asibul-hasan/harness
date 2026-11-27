import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { execFileSync, execSync } from 'node:child_process';
import * as yaml from 'js-yaml';
import {
  ActiveProjectContext,
  ProjectManifest,
  VerificationCheck,
  VerificationReport,
} from './types.js';

function normalizeFsPath(p: string): string {
  let resolved = path.resolve(p);
  try {
    resolved = fs.realpathSync(resolved);
  } catch {
    // Keep resolved path when target does not exist yet.
  }
  return process.platform === 'win32' ? resolved.toLowerCase() : resolved;
}

function runGit(args: string[], cwd: string): string | null {
  try {
    return execFileSync('git', args, {
      cwd,
      encoding: 'utf-8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
  } catch {
    return null;
  }
}

export function verifyProject8Point(targetDir: string): VerificationReport {
  const absTarget = path.resolve(targetDir);
  const home = os.homedir();
  const checks: VerificationCheck[] = [];

  // 1. Workspace Root Boundary Check
  const forbiddenRoots = [
    home,
    path.join(home, 'Development'),
    path.parse(absTarget).root,
  ].map(normalizeFsPath);

  if (forbiddenRoots.includes(normalizeFsPath(absTarget))) {
    checks.push({
      index: 1,
      id: 'workspace_boundary',
      label: 'Workspace Root Boundary',
      status: 'fail',
      detail: `Workspace root '${absTarget}' is a broad parent folder. Scope to a specific project repository.`,
    });
  } else {
    checks.push({
      index: 1,
      id: 'workspace_boundary',
      label: 'Workspace Root Boundary',
      status: 'pass',
      detail: `Scoped to project directory: ${absTarget}`,
    });
  }

  // 2. Git Repository Root Detection
  const gitRootRaw = fs.existsSync(absTarget) ? runGit(['rev-parse', '--show-toplevel'], absTarget) : null;
  const gitRoot = gitRootRaw ? path.resolve(gitRootRaw) : undefined;
  const branch = gitRoot ? runGit(['rev-parse', '--abbrev-ref', 'HEAD'], gitRoot) || 'HEAD' : undefined;

  if (!gitRoot) {
    checks.push({
      index: 2,
      id: 'git_root',
      label: 'Git Repository Root',
      status: 'fail',
      detail: 'Directory is not inside a Git repository.',
    });
  } else if (normalizeFsPath(gitRoot) === normalizeFsPath(absTarget)) {
    checks.push({
      index: 2,
      id: 'git_root',
      label: 'Git Repository Root',
      status: 'pass',
      detail: `Verified repository root: ${gitRoot}`,
    });
  } else {
    checks.push({
      index: 2,
      id: 'git_root',
      label: 'Git Repository Root',
      status: 'warn',
      detail: `Subdirectory of Git root (${gitRoot})`,
    });
  }

  const projectRoot = gitRoot || absTarget;

  // 3. Repository AGENTS.md Existence
  const agentsPath = path.join(projectRoot, 'AGENTS.md');
  if (fs.existsSync(agentsPath)) {
    checks.push({
      index: 3,
      id: 'agents_md',
      label: 'Repository AGENTS.md',
      status: 'pass',
      detail: 'Found AGENTS.md in repository root.',
    });
  } else {
    checks.push({
      index: 3,
      id: 'agents_md',
      label: 'Repository AGENTS.md',
      status: 'fail',
      detail: 'Missing AGENTS.md in repository root.',
    });
  }

  // 4. Project Manifest Verification
  const manifestPath = path.join(projectRoot, '.agent', 'project.yaml');
  let manifest: ProjectManifest | null = null;
  if (fs.existsSync(manifestPath)) {
    try {
      manifest = yaml.load(fs.readFileSync(manifestPath, 'utf-8')) as ProjectManifest;
      if (manifest?.project_id && manifest?.profile) {
        checks.push({
          index: 4,
          id: 'project_manifest',
          label: 'Project Manifest',
          status: 'pass',
          detail: `Loaded .agent/project.yaml (${manifest.project_id} · ${manifest.profile}).`,
        });
      } else {
        checks.push({
          index: 4,
          id: 'project_manifest',
          label: 'Project Manifest',
          status: 'fail',
          detail: '.agent/project.yaml is missing required fields (project_id, profile).',
        });
      }
    } catch (err: any) {
      checks.push({
        index: 4,
        id: 'project_manifest',
        label: 'Project Manifest',
        status: 'fail',
        detail: `Invalid .agent/project.yaml: ${err.message}`,
      });
    }
  } else {
    checks.push({
      index: 4,
      id: 'project_manifest',
      label: 'Project Manifest',
      status: 'fail',
      detail: 'Missing .agent/project.yaml. Project identity cannot be verified.',
    });
  }

  // 5. Git Remote Alignment Check
  const remoteOrigin = gitRoot ? runGit(['remote', 'get-url', 'origin'], projectRoot) || 'NONE' : 'NONE';
  if (remoteOrigin === 'NONE') {
    checks.push({
      index: 5,
      id: 'remote_alignment',
      label: 'Git Remote Alignment',
      status: 'warn',
      detail: 'No Git remote origin configured yet.',
    });
  } else if (manifest?.profile === 'office' && remoteOrigin.includes('github-personal')) {
    checks.push({
      index: 5,
      id: 'remote_alignment',
      label: 'Git Remote Alignment',
      status: 'fail',
      detail: `CRITICAL CONFLICT: Office project has personal remote origin (${remoteOrigin}).`,
    });
  } else if (
    manifest?.profile === 'personal' &&
    (remoteOrigin.includes('github-office') || remoteOrigin.includes('pridesys'))
  ) {
    checks.push({
      index: 5,
      id: 'remote_alignment',
      label: 'Git Remote Alignment',
      status: 'fail',
      detail: `CRITICAL CONFLICT: Personal project has office remote origin (${remoteOrigin}).`,
    });
  } else {
    checks.push({
      index: 5,
      id: 'remote_alignment',
      label: 'Git Remote Alignment',
      status: 'pass',
      detail: `Remote origin aligned: ${remoteOrigin}`,
    });
  }

  // 6. Active Git Identity Verification
  const activeGitEmail = gitRoot ? runGit(['config', 'user.email'], projectRoot) || 'UNSET' : 'UNSET';
  const activeGitName = gitRoot ? runGit(['config', 'user.name'], projectRoot) || 'UNSET' : 'UNSET';
  const expectedGitEmail = manifest?.repository?.expected_git_email;

  if (!expectedGitEmail) {
    checks.push({
      index: 6,
      id: 'git_identity',
      label: 'Active Git Identity',
      status: 'warn',
      detail: `Could not verify email (${activeGitEmail}) without expected_git_email in manifest.`,
    });
  } else if (activeGitEmail.toLowerCase() === expectedGitEmail.toLowerCase()) {
    checks.push({
      index: 6,
      id: 'git_identity',
      label: 'Active Git Identity',
      status: 'pass',
      detail: `Active Git email matches expected identity (${activeGitEmail}).`,
    });
  } else {
    checks.push({
      index: 6,
      id: 'git_identity',
      label: 'Active Git Identity',
      status: 'fail',
      detail: `Git email mismatch: active '${activeGitEmail}', expected '${expectedGitEmail}'.`,
    });
  }

  // 7. Local Memory Namespace Check
  const memoryDir = path.join(projectRoot, manifest?.memory?.local_path || '.agent/memory');
  if (fs.existsSync(memoryDir) && fs.statSync(memoryDir).isDirectory()) {
    checks.push({
      index: 7,
      id: 'memory_namespace',
      label: 'Local Memory Namespace',
      status: 'pass',
      detail: `Memory directory initialized at ${manifest?.memory?.local_path || '.agent/memory'}.`,
    });
  } else {
    checks.push({
      index: 7,
      id: 'memory_namespace',
      label: 'Local Memory Namespace',
      status: 'fail',
      detail: 'Missing .agent/memory/ directory.',
    });
  }

  // 8. Secret & Credential Hygiene Check
  let trackedSecrets: string[] = [];
  if (gitRoot) {
    const output = runGit(
      ['ls-files', '--', '.env', '*.pem', '*.key', 'id_ed25519*', 'id_rsa*'],
      projectRoot
    );
    if (output) {
      trackedSecrets = output.split(/\r?\n/).filter(Boolean);
    }
  }

  if (trackedSecrets.length > 0) {
    checks.push({
      index: 8,
      id: 'secret_hygiene',
      label: 'Secret Hygiene',
      status: 'fail',
      detail: `Sensitive files tracked in Git: ${trackedSecrets.join(', ')}`,
    });
  } else {
    checks.push({
      index: 8,
      id: 'secret_hygiene',
      label: 'Secret Hygiene',
      status: 'pass',
      detail: 'No sensitive credential files are tracked by Git.',
    });
  }

  const failCount = checks.filter((c) => c.status === 'fail').length;
  const warnCount = checks.filter((c) => c.status === 'warn').length;

  return {
    targetDir: projectRoot,
    gitRoot,
    projectId: manifest?.project_id,
    profile: manifest?.profile,
    branch,
    remoteOrigin,
    activeGitEmail,
    activeGitName,
    expectedGitEmail,
    passed: failCount === 0,
    failCount,
    warnCount,
    checks,
  };
}

export class ProjectResolver {
  private cachedContext: ActiveProjectContext | null = null;

  public resolve(targetDir?: string, options?: { fresh?: boolean }): ActiveProjectContext {
    if (!targetDir && !options?.fresh && this.cachedContext) {
      return this.cachedContext;
    }

    const startDir = targetDir || process.env.WORKBENCH_ACTIVE_PROJECT_DIR || process.cwd();
    let rootPath: string;

    try {
      rootPath = execSync('git rev-parse --show-toplevel', {
        cwd: startDir,
        encoding: 'utf-8',
        stdio: ['ignore', 'pipe', 'ignore'],
      }).trim();
      rootPath = path.resolve(rootPath);
    } catch {
      throw new Error(`Directory '${startDir}' is not inside a Git repository.`);
    }

    const manifestPath = path.join(rootPath, '.agent', 'project.yaml');
    if (!fs.existsSync(manifestPath)) {
      throw new Error(
        `Project identity manifest not found at '${manifestPath}'. Run create-project.sh to initialize.`
      );
    }

    const manifestContent = fs.readFileSync(manifestPath, 'utf-8');
    const manifest = yaml.load(manifestContent) as ProjectManifest;

    let activeGitEmail = 'UNSET';
    let activeGitName = 'UNSET';
    try {
      activeGitEmail = execSync('git config user.email', {
        cwd: rootPath,
        encoding: 'utf-8',
        stdio: ['ignore', 'pipe', 'ignore'],
      }).trim();
    } catch {}

    try {
      activeGitName = execSync('git config user.name', {
        cwd: rootPath,
        encoding: 'utf-8',
        stdio: ['ignore', 'pipe', 'ignore'],
      }).trim();
    } catch {}

    let remoteOrigin = 'NONE';
    try {
      remoteOrigin = execSync('git remote get-url origin', {
        cwd: rootPath,
        encoding: 'utf-8',
        stdio: ['ignore', 'pipe', 'ignore'],
      }).trim();
    } catch {}

    const isIdentityValid =
      activeGitEmail.toLowerCase() === manifest.repository.expected_git_email.toLowerCase();

    let isRemoteValid = true;
    if (remoteOrigin !== 'NONE') {
      if (manifest.profile === 'office' && remoteOrigin.includes('github-personal')) {
        isRemoteValid = false;
      }
      if (
        manifest.profile === 'personal' &&
        (remoteOrigin.includes('github-office') || remoteOrigin.includes('pridesys'))
      ) {
        isRemoteValid = false;
      }
    }

    const context: ActiveProjectContext = {
      rootPath,
      manifest,
      activeGitEmail,
      activeGitName,
      remoteOrigin,
      isIdentityValid,
      isRemoteValid,
    };

    if (!targetDir) {
      this.cachedContext = context;
    }

    return context;
  }
}
