# MindCore AI Security Model

## Implemented foundation controls
- Model endpoint URLs are validated; HTTPS is required except for loopback development endpoints.
- Provider credentials are designed to be supplied through the operator environment, never committed in source.
- Tool arguments are validated against their declared Zod schemas before execution.
- Session identifiers are restricted to a safe character set to prevent path traversal.
- Session data is stored locally with owner-only file creation modes where supported.
- Remote gateway access defaults to disabled in configuration.
- Local memory and session files are excluded from Git by default; they are plaintext local data, so operators must protect the host filesystem and avoid storing credentials or secrets in memory.

## Trust boundaries
Model output and loaded skill instructions are untrusted input. Plugin packages execute code in the host process and must be installed only from sources the operator trusts. A tool call is not authorization. Every production tool host must independently enforce allowlists, least privilege, approval gates for sensitive actions, timeouts, and isolation.

## Not yet implemented
This foundation does not claim to provide a complete execution sandbox, authenticated gateway, approval UI, remote-node security, or prompt-injection-proof operation. Those require separate implementation and tests.

## Secrets
Use environment variables or an external secret manager. Never commit real credentials or include them in logs, session exports, or issue reports. Rotate any credential that is exposed.
