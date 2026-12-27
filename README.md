# UIBE-Cattt
An encyclopedia of cats in UIBE.

## 惠园有猫 · 贸猫猫 2.2.27

校园猫咪图鉴微信小程序，支持查猫、留言、评分及照护信息管理。此仓库为公开源码快照，不含线上数据，也不代表当前已发布版本。

- 微信开发者工具导入仓库根目录，前端位于「图鉴」，微信云函数位于 cloudfunctions。
- 请使用自己的 AppID、云环境、存储桶和服务空间配置，替换 touristappid、example-cloud-env、example-bucket、example-space 和 REPLACE_WITH_CLIENT_SECRET。测试管理员名单已清空。勿提交真实凭据。
- 保留了前端构建依赖 miniprogram_npm。需要重新构建时，在图鉴目录执行 npm ci，再使用开发者工具构建 npm。云函数依赖需按各目录的 package.json 和目标运行平台安装，包括 sharp-runtime。
- 在独立测试环境验证后再部署。接手人还需单独获取微信后台和云服务权限。
