# Comment Likes Implementation Plan

Goal: authenticated comment likes and private in-app unread notifications.
Architecture: retain distinct trial snapshot and production document stores. Server-authenticated actor owns one idempotent like per approved note. Never trust author/actor data from client. No deployment or live-data mutation.
Tech stack: existing WeChat JavaScript/cloud functions, node:test.

- [x] Inspect comment, login, storage and page lifecycle code; preserve existing changes in task-specific backups.
- [x] Add failing dual-backend tests for idempotency, auth, counts and unread snapshots.
- [x] Implement like(id,liked), likeNotifications(), readLikes(through) in both backends. Duplicate requests do not repeat increments; self likes do not notify; unlike/re-like does not repeatedly notify.
- [x] Add client and page tests before UI implementation, keep repeat-click and stale-account/navigation guards.
- [x] Comment buttons show count/selection. My page shows private unread count, explicit mark-read action and own comment like totals. Notifications are in-app, not WeChat push.
- [x] Full offline regression and independent review; report unrun phone/deployment verification.

Review focus: concurrent likes/read acknowledgments, stale account/navigation, unapproved/deleted notes, first-use existing data without new fields, privacy and no raw identities in public responses.
Deployment: user must later deploy both changed cloud functions plus mini-program; no migration or new query index expected (like/inbox access by deterministic IDs).
