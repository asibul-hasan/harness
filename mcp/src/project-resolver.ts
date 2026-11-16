import * as fs from 'node:fs';
import * as path from 'node:path';
import { execSync } from 'node:child_process';
import * as yaml from 'js-yaml';
import { ActiveProjectContext, ProjectManifest } from './types.js';

export class ProjectResolver {
  private cachedContext: ActiveProjectContext | null = null;

  public resolve(targetDir?: string): ActiveProjectContext {
    if (this.cachedContext) {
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

    this.cachedContext = {
      rootPath,
      manifest,
      activeGitEmail,
      activeGitName,
      remoteOrigin,
      isIdentityValid,
      isRemoteValid,
    };

    return this.cachedContext;
  }
}
