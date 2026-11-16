#!/usr/bin/env python3
import sys
import json
import os

def main():
    try:
        raw_input = sys.stdin.read()
        payload = json.loads(raw_input) if raw_input.strip() else {}
    except Exception:
        payload = {}

    workspace_paths = payload.get("workspacePaths", [])
    cwd = workspace_paths[0] if workspace_paths else os.getcwd()
    manifest_path = os.path.join(cwd, ".agent", "project.yaml")

    if os.path.exists(manifest_path):
        msg = f"[Personal AI Engineering Workbench] Active project detected at '{cwd}'. Mandatory pre-flight: execute 'get_active_project' via Agent Workspace MCP to verify Git identity, scoped memory, and boundary enforcement before editing files or running write commands."
    elif cwd in [os.path.expanduser("~"), os.path.expanduser("~/Development"), "/"]:
        msg = f"[Personal AI Engineering Workbench] CAUTION: Workspace root '{cwd}' is an un-scoped directory. Under GLOBAL_RULES.md, autonomous write operations are restricted until scoped to an authorized project repository."
    else:
        msg = f"[Personal AI Engineering Workbench] Active in '{cwd}'. Call 'get_active_project' to verify project mind."

    output = {
        "injectSteps": [
            {
                "systemMessage": {
                    "systemMessage": msg
                }
            }
        ]
    }
    print(json.dumps(output))

if __name__ == "__main__":
    main()
