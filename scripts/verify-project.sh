#!/usr/bin/env bash
# ==============================================================================
# verify-project.sh
# Personal AI Engineering Workbench: 8-Point Identity & Boundary Verifier
# ==============================================================================
set -euo pipefail

TARGET_DIR="${1:-.}"
TARGET_DIR="$(cd "${TARGET_DIR}" && pwd)"

echo "=========================================================="
echo " Personal AI Engineering Workbench: Identity Verifier"
echo " Target Directory: ${TARGET_DIR}"
echo "=========================================================="

FAILED=0

fail() {
    echo "  [FAIL] $1"
    FAILED=$((FAILED + 1))
}

pass() {
    echo "  [PASS] $1"
}

warn() {
    echo "  [WARN] $1"
}

# 1. Check Working Directory is not root or general dev folder
echo ""
echo "[Check 1/8] Workspace Root Boundary Check"
HOME_DIR="${HOME}"
if [[ "${TARGET_DIR}" == "${HOME_DIR}" || "${TARGET_DIR}" == "${HOME_DIR}/Development" || "${TARGET_DIR}" == "/" ]]; then
    fail "Workspace root is set to broad parent folder '${TARGET_DIR}'. Agents must be scoped to specific project repositories!"
else
    pass "Workspace root is a specific project directory: ${TARGET_DIR}"
fi

# 2. Check Git Repository Root
echo ""
echo "[Check 2/8] Git Repository Root Detection"
if git -C "${TARGET_DIR}" rev-parse --is-inside-work-tree >/dev/null 2>&1; then
    GIT_ROOT=$(git -C "${TARGET_DIR}" rev-parse --show-toplevel)
    if [[ "${GIT_ROOT}" == "${TARGET_DIR}" ]]; then
        pass "Verified active directory matches Git repository root: ${GIT_ROOT}"
    else
        warn "Active directory is a subdirectory of Git root (${GIT_ROOT})"
    fi
else
    fail "Directory is not a Git repository. Run 'git init' or use create-project.sh."
fi

# 3. Check AGENTS.md
echo ""
echo "[Check 3/8] Repository AGENTS.md Existence"
if [[ -f "${TARGET_DIR}/AGENTS.md" ]]; then
    pass "Found AGENTS.md in repository root"
else
    fail "Missing AGENTS.md in repository root. Copy from templates/project/AGENTS.md."
fi

# 4. Check .agent/project.yaml Manifest
echo ""
echo "[Check 4/8] Project Manifest Verification"
MANIFEST="${TARGET_DIR}/.agent/project.yaml"
if [[ -f "${MANIFEST}" ]]; then
    pass "Found .agent/project.yaml"
    
    # Extract fields
    PROJECT_ID=$(grep '^project_id:' "${MANIFEST}" | awk '{print $2}' | tr -d '"' || echo "")
    PROFILE=$(grep '^profile:' "${MANIFEST}" | awk '{print $2}' | tr -d '"' || echo "")
    EXPECTED_EMAIL=$(grep 'expected_git_email:' "${MANIFEST}" | awk '{print $2}' | tr -d '"' || echo "")
    
    echo "    Project ID:     ${PROJECT_ID:-UNKNOWN}"
    echo "    Profile:        ${PROFILE:-UNKNOWN}"
    echo "    Expected Email: ${EXPECTED_EMAIL:-UNKNOWN}"
    
    if [[ -z "${PROJECT_ID}" || -z "${PROFILE}" ]]; then
        fail ".agent/project.yaml is missing required fields (project_id, profile)."
    fi
else
    fail "Missing .agent/project.yaml. Project identity cannot be verified."
    PROJECT_ID=""
    PROFILE=""
    EXPECTED_EMAIL=""
fi

# 5. Check Git Remote & Profile Alignment
echo ""
echo "[Check 5/8] Git Remote Alignment Check"
REMOTE_URL=$(git -C "${TARGET_DIR}" remote get-url origin 2>/dev/null || echo "NONE")
if [[ "${REMOTE_URL}" == "NONE" ]]; then
    warn "No Git remote 'origin' configured yet."
else
    echo "    Remote URL: ${REMOTE_URL}"
    if [[ "${PROFILE}" == "office" ]]; then
        if [[ "${REMOTE_URL}" == *"github-personal"* ]]; then
            fail "CRITICAL CONFLICT: Office project has a personal remote origin (${REMOTE_URL})!"
        else
            pass "Remote matches office profile criteria"
        fi
    elif [[ "${PROFILE}" == "personal" ]]; then
        if [[ "${REMOTE_URL}" == *"github-office"* || "${REMOTE_URL}" == *"pridesys"* ]]; then
            fail "CRITICAL CONFLICT: Personal project has an office remote origin (${REMOTE_URL})!"
        else
            pass "Remote matches personal profile criteria"
        fi
    fi
fi

# 6. Check Active Git Identity (user.email & user.name)
echo ""
echo "[Check 6/8] Active Git Identity Verification"
ACTIVE_EMAIL=$(git -C "${TARGET_DIR}" config user.email || echo "UNSET")
ACTIVE_NAME=$(git -C "${TARGET_DIR}" config user.name || echo "UNSET")

echo "    Active Git User:  ${ACTIVE_NAME}"
echo "    Active Git Email: ${ACTIVE_EMAIL}"

if [[ -n "${EXPECTED_EMAIL}" ]]; then
    if [[ "${ACTIVE_EMAIL}" == "${EXPECTED_EMAIL}" ]]; then
        pass "Active Git email matches expected project email (${ACTIVE_EMAIL})"
    else
        fail "Git email mismatch! Active is '${ACTIVE_EMAIL}', expected '${EXPECTED_EMAIL}'."
    fi
else
    warn "Could not verify email against manifest (manifest missing or expected_git_email unset)."
fi

# 7. Check Memory Namespace Isolation
echo ""
echo "[Check 7/8] Local Memory Namespace Check"
MEMORY_DIR="${TARGET_DIR}/.agent/memory"
if [[ -d "${MEMORY_DIR}" ]]; then
    pass "Local project memory namespace exists at .agent/memory/"
else
    fail "Missing .agent/memory/ directory. Local project memory is uninitialized."
fi

# 8. Secret Hygiene & Leak Prevention
echo ""
echo "[Check 8/8] Secret & Credential Hygiene Check"
LEAKS_FOUND=0
for bad_pattern in ".env" "*.pem" "*.key" "id_ed25519" "id_rsa"; do
    # Check if tracked by Git
    TRACKED=$(git -C "${TARGET_DIR}" ls-files "${bad_pattern}" 2>/dev/null || true)
    if [[ -n "${TRACKED}" ]]; then
        fail "Sensitive file pattern '${bad_pattern}' is tracked in Git: ${TRACKED}"
        LEAKS_FOUND=$((LEAKS_FOUND + 1))
    fi
done

if [[ ${LEAKS_FOUND} -eq 0 ]]; then
    pass "No sensitive credential files are tracked by Git."
fi

# Verdict
echo ""
echo "=========================================================="
if [[ ${FAILED} -eq 0 ]]; then
    echo "✓ VERIFICATION PASSED: All 8 checks succeeded."
    echo "  Agent is AUTHORIZED to perform write operations in this repository."
    echo "=========================================================="
    exit 0
else
    echo "✗ VERIFICATION FAILED: ${FAILED} check(s) failed."
    echo "  Agent is RESTRICTED from performing write operations."
    echo "  Resolve the failures above before proceeding."
    echo "=========================================================="
    exit 1
fi
