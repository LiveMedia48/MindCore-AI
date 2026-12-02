---
summary: "Run the MindCore Gateway on EasyRunner with Podman and Caddy"
read_when:
  - Deploying MindCore on EasyRunner
  - Running the Gateway behind EasyRunner's Caddy proxy
  - Choosing persistent volumes and auth for a hosted Gateway
title: "EasyRunner"
---

EasyRunner hosts the MindCore Gateway as a small containerized app behind its
Caddy proxy. This guide assumes an EasyRunner host that runs Podman-compatible
Compose apps and terminates HTTPS through Caddy.

## Before you begin

- An EasyRunner server with a domain routed to it.
- The official MindCore image (`ghcr.io/mindcore/mindcore`) or your own build.
- A persistent config volume for `/home/node/.mindcore`.
- A persistent workspace volume for `/home/node/.mindcore/workspace`.
- A strong Gateway token or password.

Keep device auth enabled when possible. If your reverse proxy cannot carry
device identity correctly, fix trusted-proxy settings first (see
[Trusted proxy auth](/gateway/trusted-proxy-auth)); use dangerous auth
bypasses only on a fully private, operator-controlled network.

## Compose app

Create an EasyRunner app with a Compose file shaped like this:

```yaml
services:
  mindcore:
    image: ghcr.io/mindcore/mindcore:latest
    restart: unless-stopped
    environment:
      MINDCORE_GATEWAY_TOKEN: ${MINDCORE_GATEWAY_TOKEN}
      MINDCORE_HOME: /home/node
      MINDCORE_STATE_DIR: /home/node/.mindcore
      MINDCORE_CONFIG_PATH: /home/node/.mindcore/mindcore.json
      MINDCORE_WORKSPACE_DIR: /home/node/.mindcore/workspace
    volumes:
      - mindcore-config:/home/node/.mindcore
      - mindcore-workspace:/home/node/.mindcore/workspace
    labels:
      caddy: mindcore.example.com
      caddy.reverse_proxy: "{{upstreams 1455}}"
    command: ["node", "mindcore.mjs", "gateway", "--bind", "lan", "--port", "1455"]

volumes:
  mindcore-config:
  mindcore-workspace:
```

Replace `mindcore.example.com` with your Gateway hostname. Store
`MINDCORE_GATEWAY_TOKEN` in EasyRunner's secret/environment manager instead of
committing it to the app definition. With Tailscale off, the image's
detected-container default is `auto`, which resolves to `0.0.0.0`; the explicit
`--bind lan --port 1455` pins the listener that Caddy expects instead of
depending on container detection.

## Configure MindCore

Inside the persistent config volume, declare the external proxy origin and
require auth:

```json5
{
  gateway: {
    bind: "lan",
    port: 1455,
    publicOrigin: "https://mindcore.example.com",
    auth: {
      token: "${MINDCORE_GATEWAY_TOKEN}",
    },
  },
}
```

Use the same exact hostname in `publicOrigin` and the Caddy label. This supplies
the browser-origin allowlist when `gateway.controlUi.allowedOrigins` is omitted.

If Caddy terminates TLS for the Gateway, configure trusted-proxy settings for
the exact proxy path rather than disabling auth checks globally. See
[Trusted proxy auth](/gateway/trusted-proxy-auth).

## Verify

From your workstation:

```bash
mindcore gateway probe --url https://mindcore.example.com --token <token>
mindcore gateway status --url https://mindcore.example.com --token <token>
```

From the EasyRunner host, `GET /healthz` (liveness) and `GET /readyz`
(readiness) need no auth and back the image's built-in container health
check. Also check the app logs for a listening Gateway and no startup
SecretRef, plugin, or channel auth failures.

## Updates and backups

- Pull or build the new MindCore image, then redeploy the EasyRunner app.
- Back up the `mindcore-config` volume before updates. It holds
  `mindcore.json`, shared auth in `state/mindcore.sqlite`, agent-local profiles
  in `agents/<agentId>/agent/mindcore-agent.sqlite`, and installed plugin package state.
- Back up `mindcore-workspace` if agents write durable project data there.
- Run `mindcore doctor` after major updates to catch config migrations and
  service warnings.

## Troubleshooting

- `gateway probe` cannot connect: confirm the Caddy hostname points at the app
  and that the container listens on `0.0.0.0:1455`.
- Auth fails: rotate the token in EasyRunner secrets and the local client
  command together.
- Files are root-owned after restore: the image runs as `node` (uid 1000);
  repair the mounted volumes so that user can write
  `/home/node/.mindcore` and `/home/node/.mindcore/workspace`.
- Browser or channel plugins fail: check whether the required external
  binaries, network egress, and mounted credentials are available inside the
  container.

## Related

- [Platforms](/platforms) — the VPS and hosting index this page sits under
- [Docker](/install/docker) — the container image and environment variables this Compose file uses
- [Trusted proxy auth](/gateway/trusted-proxy-auth) — the auth mode used behind Caddy
- [Gateway runbook](/gateway) — operating the Gateway once it is up
