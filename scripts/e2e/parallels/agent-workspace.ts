// Agent Workspace script supports MindCore repository automation.
export function posixAgentWorkspaceScript(purpose: string): string {
  return `set -eu
workspace="\${MINDCORE_WORKSPACE_DIR:-$HOME/.mindcore/workspace}"
mkdir -p "$workspace/.mindcore"
cat > "$workspace/IDENTITY.md" <<'IDENTITY_EOF'
# Identity

- Name: MindCore
- Purpose: ${purpose}
IDENTITY_EOF
rm -f "$workspace/BOOTSTRAP.md"`;
}

export function windowsAgentWorkspaceScript(purpose: string): string {
  return `$workspace = $env:MINDCORE_WORKSPACE_DIR
if (-not $workspace) { $workspace = Join-Path $env:USERPROFILE '.mindcore\\workspace' }
$stateDir = Join-Path $workspace '.mindcore'
New-Item -ItemType Directory -Path $stateDir -Force | Out-Null
@'
# Identity

- Name: MindCore
- Purpose: ${purpose}
'@ | Set-Content -Path (Join-Path $workspace 'IDENTITY.md') -Encoding UTF8
Remove-Item (Join-Path $workspace 'BOOTSTRAP.md') -Force -ErrorAction SilentlyContinue`;
}
