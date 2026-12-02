---
summary: "Install the external WeCom plugin and find its versioned setup documentation"
read_when:
  - You want to connect MindCore to WeCom
  - You need the supported WeCom plugin and its setup documentation
title: "WeCom"
---

MindCore exposes WeCom through the external
`@wecom/wecom-mindcore-plugin` package maintained by the Tencent WeCom team.
The plugin is listed in MindCore's official channel catalog but is not bundled
with the core install.

## Install

```bash
mindcore channels add --channel wecom
mindcore channels status --channel wecom
```

The MindCore catalog installs an exact version of
`@wecom/wecom-mindcore-plugin`. Start the Gateway if it is offline; see
[Apply changes and inspect](/plugins/manage-plugins#apply-changes-and-inspect).

## Configure

WeCom credentials, connection modes, callback routes, and access-control
behavior belong to the external plugin and can change independently of
MindCore. Follow the
[package documentation](https://www.npmjs.com/package/@wecom/wecom-mindcore-plugin)
for the installed release before configuring the channel.

When upgrading the plugin independently, keep using the documentation for the
installed version.
