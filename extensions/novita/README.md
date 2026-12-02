# MindCore NovitaAI provider

Official MindCore provider plugin for NovitaAI's OpenAI-compatible API.

Video task polling honors the provider's private-network policy even without a
proxy override. Generated video downloads keep their separate asset boundary.

## Install

```sh
mindcore plugins install @openclaw/novita-provider
mindcore gateway restart
```

## Docs

See `docs/providers/novita.md` in the MindCore repository, or the published
docs at `https://docs.mindcore.ai/providers/novita`.
