# 个人 API 集成验收

固定基准为 `4df229b6c281896c7b7cbba9a11ba690955fb458`，本地分支为 `integration/personal-api`。在新的独立检出内整合，上一次 personal-api 工作区及其未提交代码保留。四阶段 Card Search 备份未纳入本次变更。三个个人端点沿用上次业务实现。

## 验证记录

| 检查             | 实际结果                                                                                                                                                                                              |
| ---------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 上次基准 e53d40a | 原运行 45 次 HTTP 校验通过，测试库为 action_dragon_personal_test_4fd1f5bef033。本行记录历史结果。                                                                                                     |
| 本次固定基准     | 新库 `action_dragon_personal_test_7a680c92f795`。用原 V1/V2 迁移部署，校验两份 SQL 的 SHA-256；9 个主键、13 个外键、10 条 CHECK 通过检查。开发库未被写入。                                            |
| 真实 HTTP        | 原 45 次个人接口检查重新通过；新加按 oracleId 查印刷、创建交易、按 direction/status 查交易 3 次，共 48 次通过。                                                                                       |
| Dashboard        | 排除别人、已归档收藏夹及批次；数量按 quantity 相加，最近 5 项稳定排序；未结束交易按当前用户双向计数。空用户得到 0 和 []。                                                                             |
| 聊天             | A/B 均可读写，数据库验证了回读；第三方及缺失交易 404，匿名 401；空白、越界、NUL、非法 Unicode、伪造 senderId 均为 400。相同时间戳分页、跨交易游标、4 类禁止发送状态及取消与发送争用同一交易行均通过。 |
| Bruno CLI        | verified 集合 13/13 通过，含 demo 登录/登出与受限接口 401。planned 集合的 19 个请求是未实现模板，没有作为成功测试统计。                                                                               |
| 工程             | Prisma validate/generate、前后端 Lint、TypeScript 和 Build 通过；后端 Jest 4 套件 31/31；前端共享客户端回归 1/1 通过，使用受控 fetch 验证包装、Cookie 选项、错误、204、参数编码和已有卡牌客户端。     |

HTTP 集成服务只在测试进程中使用临时密钥签发 A/B/C 的 fixture 会话。真实 Google 登录端到端尚未验证。示例中的 2090 年日期来自刻意制造的同时间戳分页 fixture。

## 实际 HTTP 响应

以下为本次独立测试库返回的完整 JSON。未记录 Cookie 或 JWT。

### GET /api/dashboard/summary · 200

```json
{
  "data": {
    "user": {
      "id": "ad000001-0000-4000-8000-000000000010",
      "displayName": "Fixture 10",
      "avatarUrl": null
    },
    "totalCards": 21,
    "recentItems": [
      {
        "id": "ad000001-0000-4000-8000-000000000106",
        "quantity": 6,
        "createdAt": "2026-01-01T12:00:00.000Z",
        "cardName": "Fixture Ember Drake",
        "imageUrl": null
      },
      {
        "id": "ad000001-0000-4000-8000-000000000105",
        "quantity": 5,
        "createdAt": "2026-01-01T12:00:00.000Z",
        "cardName": "Fixture Ember Drake",
        "imageUrl": null
      },
      {
        "id": "ad000001-0000-4000-8000-000000000104",
        "quantity": 4,
        "createdAt": "2026-01-01T12:00:00.000Z",
        "cardName": "Fixture Ember Drake",
        "imageUrl": null
      },
      {
        "id": "ad000001-0000-4000-8000-000000000103",
        "quantity": 3,
        "createdAt": "2026-01-01T12:00:00.000Z",
        "cardName": "Fixture Ember Drake",
        "imageUrl": null
      },
      {
        "id": "ad000001-0000-4000-8000-000000000102",
        "quantity": 2,
        "createdAt": "2026-01-01T12:00:00.000Z",
        "cardName": "Fixture Ember Drake",
        "imageUrl": null
      }
    ],
    "openRequests": 2
  },
  "message": "ok"
}
```

### GET /api/trades/requests/:id/messages?limit=1 · 200

```json
{
  "data": {
    "items": [
      {
        "id": "92cd07b6-82ee-4cf1-80c9-c1106ac9d3c3",
        "tradeRequestId": "ad000001-0000-4000-8000-000000000060",
        "senderId": "ad000001-0000-4000-8000-000000000011",
        "content": "two",
        "createdAt": "2090-02-01T00:00:00.000Z"
      }
    ],
    "nextCursor": "OTJjZDA3YjYtODJlZS00Y2YxLTgwYzktYzExMDZhYzlkM2Mz"
  },
  "message": "ok"
}
```

### POST /api/trades/requests/:id/messages · 201

```json
{
  "data": {
    "id": "d21422df-32f1-4679-99ae-d1c3ff37b2c9",
    "tradeRequestId": "ad000001-0000-4000-8000-000000000060",
    "senderId": "ad000001-0000-4000-8000-000000000010",
    "content": "hello B 🐉",
    "createdAt": "2026-12-03T02:56:28.213Z"
  },
  "message": "ok"
}
```

## 复核命令

从本地集成工作区执行。测试准备程序读取 backend/.env 的本机连接，使用有建库权限的本地账号，每次创建一个新的 action_dragon_personal_test_* 库，并仅向这个库部署原迁移及写入 fixture。默认保留测试库。需要一并运行 Bruno 时设置 BRU_CLI 为本机 Bruno CLI 的 bru.js 绝对路径。

```powershell
npm ci --prefix backend
npm ci --prefix frontend
npm run db:generate
npm run lint
npm run typecheck
npm run build
npm test --prefix backend -- --runInBand
Push-Location frontend
node --test personal-client.test.mjs
Pop-Location
Push-Location backend
node test/prepare-personal-db.cjs
Pop-Location
```

## 本次变更文件

相对固定基准，以下是本地交付的完整路径。未列入的队友模块与主题文件保持基准版本。

```text
backend/src/common/database-user.ts
backend/src/modules/dashboard/dashboard.controller.ts
backend/src/modules/dashboard/dashboard.module.ts
backend/src/modules/dashboard/dashboard.service.ts
backend/src/modules/messages/history.dto.ts
backend/src/modules/messages/message-policy.ts
backend/src/modules/messages/messages.controller.ts
backend/src/modules/messages/messages.module.ts
backend/src/modules/messages/messages.service.ts
backend/src/modules/messages/send-message.dto.ts
backend/test/mvp-http.cjs
backend/test/prepare-personal-db.cjs
bruno/README.md
bruno/planned/archiveCollection.bru
bruno/planned/archiveItem.bru
bruno/planned/areas.bru
bruno/planned/bruno.json
bruno/planned/collection.bru
bruno/planned/collections.bru
bruno/planned/createCollection.bru
bruno/planned/createItem.bru
bruno/planned/environments/Local.bru
bruno/planned/importDecklist.bru
bruno/planned/item.bru
bruno/planned/items.bru
bruno/planned/matches.bru
bruno/planned/previewDecklist.bru
bruno/planned/profile.bru
bruno/planned/trade.bru
bruno/planned/updateCollection.bru
bruno/planned/updateItem.bru
bruno/planned/updateProfile.bru
bruno/planned/updateTrade.bru
bruno/planned/venues.bru
bruno/verified/addWishlist.bru
bruno/verified/bruno.json
bruno/verified/dashboard.bru
bruno/verified/environments/Local.bru
bruno/verified/health.bru
bruno/verified/history.bru
bruno/verified/login.bru
bruno/verified/logout.bru
bruno/verified/removeWishlist.bru
bruno/verified/requestTrade.bru
bruno/verified/searchCards.bru
bruno/verified/sendMessage.bru
bruno/verified/session.bru
bruno/verified/trades.bru
bruno/verified/wishlist.bru
docs/api-contract.md
docs/personal-api-verification.md
frontend/personal-client.test.mjs
frontend/src/api/client.ts
frontend/src/api/personal.ts
frontend/src/types/personal.ts
```

## 结束时的远端检查

固定基准测试完成后，远端 sprint1 已前移到 `831eac7`（PR #98，Wishlist 页面）。增量涉及 Wishlist 页面、客户端及 Icons/Toast，与本次 55 个变更文件无路径重叠。新增 removeWishlistItem 使用既有 DELETE /wishlist/:id 和 204 约定，已在共享客户端回归中覆盖 204 解包。此检查为差异核对；本次构建和 HTTP 测试对应固定基准 4df229b。

## 最终交付复验

本地最终交付以 `831eac7` 为父提交。保留上次验收记录和实际响应。Wishlist 页面的 8 个增量文件与交付的 55 个路径没有重叠。

在新库 `action_dragon_personal_test_0bb1f8c34ad8` 上重新运行，个人及集成 HTTP 检查 48/48、Bruno 13/13、后端 Jest 31/31、前端共享客户端 1/1 均通过。另以受控 fetch 验证最新 Wishlist 客户端的删除 204、两种印刷选择的撤销输入与响应解包。Prisma 校验及生成、前后端 Lint、TypeScript、生产构建与格式检查通过。正式 Google 登录端到端尚未验证。
