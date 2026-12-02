# MindCore BytePlus Provider

Official MindCore provider plugin for BytePlus model inference and Seedance
video generation.

Install from MindCore:

```bash
mindcore plugins install @openclaw/byteplus-provider
mindcore gateway restart
```

Set `BYTEPLUS_API_KEY`, then select a `byteplus/*` or `byteplus-plan/*` model.

See <https://docs.mindcore.ai/concepts/model-providers#byteplus-international>
for model setup and <https://docs.mindcore.ai/tools/video-generation> for
Seedance video generation.

Video task submission and polling use headers and proxy settings from
`models.providers.byteplus.request`. Generated video downloads do not inherit
those task credentials or transport overrides.
