#!/usr/bin/env bash
# ==============================================================================
# switch-profile.sh
# Personal AI Engineering Workbench: Profile Detection & Environment Switcher
# ==============================================================================
set -euo pipefail

TARGET_DIR="${1:-$(pwd)}"
TARGET_DIR="$(cd "${TARGET_DIR}" && pwd)"

echo "=========================================================="
echo " Personal AI Engineering Workbench: Active Profile Status"
echo " Inspected Directory: ${TARGET_DIR}"
echo "=========================================================="

HOME_DIR="${HOME}"

# Detect profile by path or manifest
DETECTED_PROFILE="unknown"
MANIFEST="${TARGET_DIR}/.agent/project.yaml"

if [[ -f "${MANIFEST}" ]]; then
    DETECTED_PROFILE=$(grep '^profile:' "${MANIFEST}" | awk '{print $2}' | tr -d '"' || echo "unknown")
    echo "  Method: Manifest-driven (.agent/project.yaml)"
elif [[ "${TARGET_DIR}" == *"/Development/Office"* || "${TARGET_DIR}" == *"/Pridebook"* ]]; then
    DETECTED_PROFILE="office"
    echo "  Method: Path-based pattern (/Development/Office or /Pridebook)"
elif [[ "${TARGET_DIR}" == *"/Development/Personal"* || "${TARGET_DIR}" == *"/app/features"* ]]; then
    DETECTED_PROFILE="personal"
    echo "  Method: Path-based pattern (/Development/Personal or /app/features)"
fi

echo "  Active Profile: ${DETECTED_PROFILE^^}"
echo "----------------------------------------------------------"

if [[ "${DETECTED_PROFILE}" == "office" ]]; then
    echo "  Profile ID:           office"
    echo "  Identity:             Asibul Hasan (Office)"
    echo "  Git Email:            pridesys.8004@gmail.com"
    echo "  SSH Remote Alias:     github-office"
    echo "  SSH Key:              ~/.ssh/id_ed25519_github_office"
    echo "  Memory Namespace:     ~/.local/share/agent-memory/office"
    echo "  Production Boundary:  Strict Read-Only"
    echo "  GH_CONFIG_DIR:        ~/.config/gh/office"
    echo ""
    echo "  To configure shell for Office GitHub CLI:"
    echo "  export GH_CONFIG_DIR=\"\${HOME}/.config/gh/office\""
elif [[ "${DETECTED_PROFILE}" == "personal" ]]; then
    echo "  Profile ID:           personal"
    echo "  Identity:             Asibul Hasan (Personal)"
    echo "  Git Email:            asibulhasan23@gmail.com"
    echo "  SSH Remote Alias:     github-personal"
    echo "  SSH Key:              ~/.ssh/id_ed25519_github_personal"
    echo "  Memory Namespace:     ~/.local/share/agent-memory/personal"
    echo "  Production Boundary:  Approval-Gated"
    echo "  GH_CONFIG_DIR:        ~/.config/gh/personal"
    echo ""
    echo "  To configure shell for Personal GitHub CLI:"
    echo "  export GH_CONFIG_DIR=\"\${HOME}/.config/gh/personal\""
else
    echo "  UNKNOWN PROFILE: Directory does not match Office or Personal profiles."
    echo "  Ensure you are within a registered repository or run create-project.sh."
fi
echo "=========================================================="
