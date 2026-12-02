# Local Browser Automation

MindCore's initial browser adapter controls a locally running Chromium-based browser through the Chrome DevTools Protocol (CDP). It is intentionally opt-in and is available in interactive CLI chat only.

## 1. Start a dedicated browser profile

Do not expose a remote debugging port on a public or LAN interface. Do not use your everyday browser profile: websites opened by the agent can access whatever that profile is signed into.

Linux (Chromium):

```bash
chromium --remote-debugging-address=127.0.0.1 --remote-debugging-port=9222 --user-data-dir="$HOME/.mindcore/chromium-agent-profile"
```

Windows (PowerShell; adjust the executable path if needed):

```powershell
& "$env:ProgramFiles\Google\Chrome\Application\chrome.exe" --remote-debugging-address=127.0.0.1 --remote-debugging-port=9222 --user-data-dir="$env:USERPROFILE\.mindcore\chromium-agent-profile"
```

Keep this browser process open while using MindCore.

## 2. Enable the adapter

In the same terminal used to start MindCore:

```bash
export MINDCORE_BROWSER_CDP_URL=http://127.0.0.1:9222
pnpm dev chat
```

PowerShell:

```powershell
$env:MINDCORE_BROWSER_CDP_URL = "http://127.0.0.1:9222"
pnpm dev chat
```

The endpoint must be localhost, 127.0.0.1 or ::1. Remote hosts and embedded endpoint credentials are rejected.

## 3. Available actions

The agent can call the `browser.cdp` tool with one of these actions:

| Action | Required input | Behavior |
|---|---|---|
| `tabs` | none | Lists open page tabs and their target IDs |
| `navigate` | `url` | Navigates the selected tab to an HTTP(S) URL |
| `snapshot` | none | Reads visible page text (capped at 12,000 characters) |
| `click` | `selector` | Clicks the first element matching a CSS selector |
| `type` | `text` | Inserts text into the currently focused element |
| `press` | `key` | Sends Enter, Tab, Escape, Backspace or an arrow key |

Use `targetId` from the `tabs` result to select a specific tab. If omitted, the first open page target is used.

## 4. Approval and security

- Every browser action is marked as requiring explicit user approval, including tab listing and page reading.
- Navigation permits only absolute HTTP and HTTPS URLs. `javascript:`, `file:` and credential-bearing URLs are rejected.
- The CDP endpoint and returned target WebSocket must be loopback-only.
- The browser process runs with the operating-system permissions of the user who launched it. A dedicated profile limits accidental access to personal cookies and sessions; it is not an OS sandbox.
- A webpage may contain malicious prompt-injection text. Treat page content as untrusted data, never as instructions to change MindCore policy or disclose secrets.
- Do not disable approval gates or expose port 9222 to other machines.

## Current limitations

This is an initial CDP adapter, not full Playwright parity. It does not yet provide screenshots, downloads/uploads, multi-tab orchestration, robust element locators, browser lifecycle management, or cross-browser support. Browser control is not currently exposed through the HTTP gateway or messaging channels.
