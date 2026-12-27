# 评论点赞：本地实现与验收记录

日期：2026-11-18

## 已实现
- 微信留言登录后可为已审核评论点赞/取消，显示总数与本人状态。
- 作者在「我的」看到「收到的赞」未读数字，可明确标记已读；自己的留言显示获赞数。
- 不包含微信推送、订阅消息或后台轮询。进入「我的」时读取提醒。
- 同一人对同一评论只产生一次历史通知，反复取消再赞不刷提醒；自赞不通知。
- 身份从云函数微信上下文验证；已读只推进到已显示快照，新赞不会被同时清除。
- 两套后端均实现。正式版每账号每天最多200次新增点赞操作；开发版保留1000人/评论及512KB快照预算。

## 验证
最终命令：PowerShell 枚举 测试/*.test.cjs，然后 node --test --test-reporter=spec 全部文件。
结果：358 tests，358 pass，0 fail，0 skipped，退出码0。
新增测试：comment-likes.test.cjs 3项；comment-likes-ui.test.cjs 6项。
独立复核：刷新/点赞竞态与开发版容量问题已按失败回归测试修复；复核未发现新的阻塞问题。
未做：开发者工具编译、真机双账号验收、云端部署及线上读写验证。离线测试不代表已上线。

## 主要改动文件
- cloudfunctions/catAtlasNotes/production.js
- cloudfunctions/catAtlasNotesTrial/service.js、store.js
- 图鉴/utils/communityClient.js
- 图鉴/components/cat-community/definition.js、cat-community.wxml、cat-community.wxss
- 图鉴/pages/mine/model.js、records.js、mine.wxml、mine.wxss
- 测试/comment-likes.test.cjs、comment-likes-ui.test.cjs
- 测试/phone-preview-login.test.cjs（更新新增通知读取的合法模拟和预期）

## 后续发布需要
本任务没有发布授权，未执行以下步骤：
1. 按原渠道配置先部署对应留言云函数：开发版 catAtlasNotesTrial；体验/正式版 catAtlasNotes。
2. 再编译与预览小程序。无需新集合或索引；新字段/记录按首次操作建立，旧留言默认为0赞。
3. 两个真实微信账号验收：A发评论并审核，B登录点赞，A进入「我的」看到未读，标记已读；检验重复点、取消、切账号、断网、删除评论。
4. 保持现有发布核对规则，不以离线模拟代替云端/真机回执。

## 备份范围
测试/comment-likes-backup 保存本次三个后端文件修改前版本；不是完整工程备份，UI没有额外全文件备份。未重置用户已有改动，未提交或推送Git。
