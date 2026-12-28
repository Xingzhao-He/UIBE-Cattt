# 惠园有猫 · UIBE-Cattt

对外经济贸易大学爱心社的校园猫咪图鉴微信小程序「贸猫猫」。基于北大猫协开源项目《燕园猫速查手册》制作。

## 微信云版

当前代码对应迁移体验版及后续修复。正式发布状态以微信公众平台为准。旧版源码见 [2.2.27 快照](https://github.com/Xingzhao-He/UIBE-Cattt/tree/680c138fd77f82e84b6a59b3921b958fb02acb09)。根目录的阿里云服务、旧文档、上线工具和历史测试保留供参考。

- 在[查猫](图鉴/pages/index)按花色浏览、搜索档案、查看相册与关系图。在校猫咪优先展示待领养者，其他状态按对应日期倒序，同值按档案 ID 排列。
- 在[猫咪详情](图鉴/pages/catDetail)评分、留言、点赞，在个人页查看审核状态。可从[关于](图鉴/pages/about)查看照护公示或复制项目链接。
- [图鉴服务](cloudfunctions/atlasV2)与[留言服务](cloudfunctions/catAtlasNotes)共用微信审核组。审核员可管理图鉴，组长管理邀请、撤权与交接。受邀人接受有效邀请后即可加入。后端逐次校验权限。

## 本地开发

1. 将仓库根目录导入微信开发者工具。用自己的小程序 AppID 替换 touristappid，用自己的隔离环境与存储桶替换 example-cloud-env、example-dev-env 和 example-bucket。请勿将真实配置或用户数据提交到公开仓库。
2. 使用 Node.js 20。两个云函数分别安装各自的依赖。公开源码通过 npm 引用 sharp 0.32.6，部署时须在与目标云函数匹配的 Linux 环境准备原生依赖。
3. 源码不含业务数据、云文件、照片清单、成员名单或密钥。服务端使用私有集合 mm_atlas_v2 与 mm_notes_v1。前者的 catalog 文档包含 version 及 UIBECAT、UIBECATCategories、UIBECATCareLive 数组。archive.json 仅放自己已核验的历史文件名。
4. 两个函数需配置同一 MM_NOTES_OWNER_SEED。留言服务另需 MM_NOTES_ENV 和 MM_NOTES_CHANNEL。图鉴要求审核组签章的环境与当前环境一致，通道为 release。请在独立环境中用已验证的负责人身份初始化角色和签章，参见 [bootstrap.js](cloudfunctions/catAtlasNotes/bootstrap.js)。此配置下体验版和正式版共用图鉴及留言数据。

在仓库根目录运行离线回归测试，无需微信登录。

~~~sh
node --test 测试/wechat-v2.test.cjs
~~~

## 开发与维护

小程序开发：circle、Gemini、ChatGPT、锤锤、何星昭

请勿在公开 Issue、提交记录或截图中提供用户数据、密钥或后台登录信息。
