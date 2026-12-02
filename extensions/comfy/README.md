# @openclaw/comfy-provider

Official ComfyUI image, video, and music generation provider plugin for
MindCore.

## Install

```bash
mindcore plugins install @openclaw/comfy-provider
mindcore gateway restart
```

## Configure

Local ComfyUI workflows do not require credentials. Comfy Cloud workflows use
`COMFY_API_KEY` or `COMFY_CLOUD_API_KEY`.

Full workflow, model, and provider configuration:

- https://docs.mindcore.ai/providers/comfy

## Package

- Plugin id: `comfy`
- Package: `@openclaw/comfy-provider`
- Minimum MindCore host: `2026.7.2`
