# Setup & Onboarding Guide

Step-by-step instructions for installing and running the Personal AI Engineering Workbench on Ubuntu/Linux.

---

## Step 1: Clone the Repository
Clone this workbench to your preferred central tooling location and export `WORKBENCH_HOME`:
```bash
git clone <your-private-workbench-repo> ~/Development/personal-ai-engineering-workbench
cd ~/Development/personal-ai-engineering-workbench
export WORKBENCH_HOME="$(pwd)"
```

---

## Step 2: Generate Dedicated SSH Keys
Generate separate SSH keys for your office and personal GitHub accounts:

```bash
# 1. Office GitHub Key
ssh-keygen -t ed25519 -C "pridesys.8004@gmail.com" -f ~/.ssh/id_ed25519_github_office

# 2. Personal GitHub Key
ssh-keygen -t ed25519 -C "asibulhasan23@gmail.com" -f ~/.ssh/id_ed25519_github_personal
```

Copy each public key to the respective GitHub account:
- `cat ~/.ssh/id_ed25519_github_office.pub` -> Add to Corporate/Office GitHub Account Settings -> SSH Keys.
- `cat ~/.ssh/id_ed25519_github_personal.pub` -> Add to Personal GitHub Account Settings -> SSH Keys.

---

## Step 3: Run the Initialization Script
```bash
./scripts/init-workspace.sh
```
This script will:
- Create `~/Development/Office` and `~/Development/Personal`.
- Create `~/.config/git/office.inc` and `personal.inc`.
- Configure `~/.gitconfig` with `includeIf` directives for automatic identity selection.
- Update `~/.ssh/config` with host aliases `github-office` and `github-personal`.

---

## Step 4: Scaffold or Onboard a Project

### Option A: Create a New Project
```bash
# Office Project
./scripts/create-project.sh --profile office --name pride-erp-frontend

# Personal Project
./scripts/create-project.sh --profile personal --name aidlypms
```

### Option B: Onboard an Existing Repository
If you already have a repository (e.g. in `~/Pridebook` or `~/app/features/aidly`):
```bash
# Run create-project pointing to the existing directory:
./scripts/create-project.sh --profile personal --name aidly --dir ~/app/features/aidly
```

---

## Step 5: Verify Isolation
Navigate to the project and run the 8-point identity verifier:
```bash
cd ~/app/features/aidly
"${WORKBENCH_HOME}/scripts/verify-project.sh"
```
Once all 8 checks pass, launch your AI agent with confidence!

---

## Step 6: Launch Aidly AI Desktop App (Windows & Ubuntu 26.04 LTS)

Aidly AI ships as a native desktop application (`apps/desktop` Electron shell + embedded `apps/daemon` + React UI `apps/web`) inside this portable repository, with native OS folder pickers, system tray, and OS keychain (`safeStorage`) integration.

### Ubuntu 26.04 LTS / Linux Setup
```bash
# Node.js 20.19+ or Node 24 LTS required
node -v

# Install dependencies once from repository root
npm install

# Launch the native Aidly AI Desktop Application
./scripts/start-desktop.sh
# Or via the unified CLI:
./scripts/workbench desktop
```

For packaging Ubuntu `.deb` / `.AppImage` installers:
```bash
npm run pack:linux
```

### Windows Setup (PowerShell)
```powershell
npm install
npm run desktop
```

For packaging Windows `.exe` installer / portable build:
```powershell
npm run pack:win
```

*(Optional headless/browser dev mode remains available via `./scripts/start-harness.sh` or `npm run dev`.)*

> **Local LLM Note:** If Ollama is running on `http://127.0.0.1:11434`, Aidly AI automatically discovers installed Ollama models. Optional cloud API keys (`OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, `GEMINI_API_KEY`) can be placed in a gitignored `.env` file or added in **Settings → AI providers**.
