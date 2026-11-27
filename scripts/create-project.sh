#!/usr/bin/env bash
# ==============================================================================
# create-project.sh
# Personal AI Engineering Workbench: Isolated Project Mind Scaffolder
# ==============================================================================
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
WORKBENCH_ROOT="${WORKBENCH_HOME:-$(cd "${SCRIPT_DIR}/.." && pwd)}"

PROFILE=""
PROJECT_NAME=""
TARGET_DIR=""

usage() {
    echo "Usage: $0 --profile <office|personal> --name <project-slug> [--dir <path>]"
    echo ""
    echo "Options:"
    echo "  --profile  'office' or 'personal' (Required)"
    echo "  --name     Project slug / repository name (Required)"
    echo "  --dir      Custom directory path (Optional)"
    exit 1
}

while [[ $# -gt 0 ]]; do
    case "$1" in
        --profile)
            PROFILE="$2"
            shift 2
            ;;
        --name)
            PROJECT_NAME="$2"
            shift 2
            ;;
        --dir)
            TARGET_DIR="$2"
            shift 2
            ;;
        -h|--help)
            usage
            ;;
        *)
            echo "Unknown argument: $1"
            usage
            ;;
    esac
done

if [[ -z "${PROFILE}" || -z "${PROJECT_NAME}" ]]; then
    echo "Error: Both --profile and --name are required."
    usage
fi

if [[ "${PROFILE}" != "office" && "${PROFILE}" != "personal" ]]; then
    echo "Error: --profile must be either 'office' or 'personal'."
    exit 1
fi

# Determine default target directory
if [[ -z "${TARGET_DIR}" ]]; then
    if [[ "${PROFILE}" == "office" ]]; then
        TARGET_DIR="${HOME}/Development/Office/${PROJECT_NAME}"
    else
        TARGET_DIR="${HOME}/Development/Personal/${PROJECT_NAME}"
    fi
fi

# Expand ~ if passed
TARGET_DIR="${TARGET_DIR/#\~/$HOME}"

echo "=========================================================="
echo " Creating Isolated Project Mind: ${PROJECT_NAME}"
echo " Profile:   ${PROFILE}"
echo " Directory: ${TARGET_DIR}"
echo "=========================================================="

mkdir -p "${TARGET_DIR}/.agent/memory"
mkdir -p "${TARGET_DIR}/.agent/skills"
mkdir -p "${TARGET_DIR}/.agent/runbooks/scripts"

# Initialize Git repository if not present
if [ ! -d "${TARGET_DIR}/.git" ]; then
    echo "-> Initializing Git repository..."
    git -C "${TARGET_DIR}" init -b main
fi

# 1. Copy and customize project.yaml
echo "-> Scaffolding .agent/project.yaml..."
PROJECT_YAML="${TARGET_DIR}/.agent/project.yaml"

if [[ "${PROFILE}" == "office" ]]; then
    GIT_HOST="github-office"
    GIT_EMAIL="pridesys.8004@gmail.com"
else
    GIT_HOST="github-personal"
    GIT_EMAIL="asibulhasan23@gmail.com"
fi

cat << EOF > "${PROJECT_YAML}"
schema_version: "1.0.0"
project_id: "${PROJECT_NAME}"
name: "${PROJECT_NAME}"
description: "Isolated project mind for ${PROJECT_NAME}"
profile: "${PROFILE}"

repository:
  remote_origin: "git@${GIT_HOST}:${PROJECT_NAME}/${PROJECT_NAME}.git"
  default_branch: "main"
  expected_git_email: "${GIT_EMAIL}"

stack:
  language: "typescript"
  framework: "nodejs"
  database: "postgresql"
  runtime: "node-22"

commands:
  install: "npm install"
  lint: "npm run lint"
  test: "npm test"
  build: "npm run build"

memory:
  local_path: ".agent/memory"
  allow_auto_sync: false

servers:
  allowed_server_ids:
    - "${PROJECT_NAME}-staging"
    - "${PROJECT_NAME}-production"
EOF

# 2. Copy documentation, status, skills, and runbook templates
echo "-> Copying STATUS.md, CONTEXT.md, DECISIONS.md, SERVER_RUNBOOK.md..."
cp "${WORKBENCH_ROOT}/templates/project/STATUS.md" "${TARGET_DIR}/.agent/STATUS.md"
cp "${WORKBENCH_ROOT}/templates/project/CONTEXT.md" "${TARGET_DIR}/.agent/CONTEXT.md"
cp "${WORKBENCH_ROOT}/templates/project/DECISIONS.md" "${TARGET_DIR}/.agent/DECISIONS.md"
cp "${WORKBENCH_ROOT}/templates/project/SERVER_RUNBOOK.md" "${TARGET_DIR}/.agent/SERVER_RUNBOOK.md"
cp "${WORKBENCH_ROOT}/templates/project/skills/README.md" "${TARGET_DIR}/.agent/skills/README.md"
cp "${WORKBENCH_ROOT}/templates/project/runbooks/scripts/README.md" "${TARGET_DIR}/.agent/runbooks/scripts/README.md"

# 3. Create project memory files
echo "-> Initializing private project memory namespace..."
touch "${TARGET_DIR}/.agent/memory/architecture.md"
touch "${TARGET_DIR}/.agent/memory/development-rules.md"
touch "${TARGET_DIR}/.agent/memory/decisions.md"
touch "${TARGET_DIR}/.agent/memory/progress.md"
cp "${WORKBENCH_ROOT}/templates/memory/PENDING_MEMORY.md" "${TARGET_DIR}/.agent/memory/pending-memory.md"

cat << EOF > "${TARGET_DIR}/.agent/memory/README.md"
# Project Memory: ${PROJECT_NAME}

This directory stores verified facts, architectural discoveries, and development decisions for this project.
Never commit private credentials or secrets into memory files.
EOF

# 4. Copy project AGENTS.md
echo "-> Installing project-level AGENTS.md..."
cp "${WORKBENCH_ROOT}/templates/project/AGENTS.md" "${TARGET_DIR}/AGENTS.md"

# 5. Create basic .gitignore if none exists
if [ ! -f "${TARGET_DIR}/.gitignore" ]; then
    cat << 'EOF' > "${TARGET_DIR}/.gitignore"
.env
.env.*
node_modules/
dist/
build/
*.log
.DS_Store
EOF
fi

# 6. Verify Git identity resolution
echo "-> Verifying Git conditional identity for ${TARGET_DIR}..."
ACTIVE_EMAIL=$(git -C "${TARGET_DIR}" config user.email || echo "UNSET")

echo "  Active Git Email: ${ACTIVE_EMAIL}"
echo "  Expected Email:   ${GIT_EMAIL}"

if [[ "${ACTIVE_EMAIL}" == "${GIT_EMAIL}" ]]; then
    echo "  ✓ Git conditional identity matched successfully!"
else
    echo "  ! Note: Active Git email is '${ACTIVE_EMAIL}'. Run scripts/init-workspace.sh to configure includeIf."
fi

echo ""
echo "✓ Project '${PROJECT_NAME}' successfully initialized with isolated mind."
echo "  Open this project directly in your agent client:"
echo "  cd ${TARGET_DIR}"
