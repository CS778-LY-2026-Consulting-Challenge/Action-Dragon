# Action Dragon 业务验收

## 2026-12-10 · Complete Trade 回归通过

本次在 cc0314b 合并 sprint1 2608df9 的工作区复测。下文 12 月 8 日的 HTTP 400 属于旧版，已不再阻塞本次双确认流程。只在独立本机 PostgreSQL 测试库操作。没有使用预置的 COMPLETED 请求作为结算证据。

### API 与库存

`backend/test/mvp-http.cjs` 使用签名测试会话及初始库存，C 向持卡人 B 发起新请求。B 接受，C 选点，B 发消息。C 先确认，B 后确认。每步均通过 GET /items 和 GET /dashboard/summary 对照。表内数值为 **持卡总数 / 开放交易数**，既有请求也计入总数。

| 阶段             | A（无关） | B（持卡人） | C（请求人） | B 目标批次数量 / 可交易字段 |
| ---------------- | --------- | ----------- | ----------- | --------------------------- |
| PENDING          | 25 / 1    | 6 / 2       | 0 / 1       | 3 / 1                       |
| ACCEPTED         | 25 / 1    | 6 / 2       | 0 / 1       | 3 / 1                       |
| C 确认并重试     | 25 / 1    | 6 / 2       | 0 / 1       | 3 / 1                       |
| 双方确认         | 25 / 1    | 5 / 1       | 1 / 0       | 2 / 0                       |
| 双方各再提交一次 | 25 / 1    | 5 / 1       | 1 / 0       | 2 / 0                       |

首次确认后 C 的 viewerStatus 为 COMPLETED，B 仍看到 ACCEPTED，共享状态仍为 ACCEPTED。取消、修改地点均返回 409。双确认后 C 收到一张且未挂出，最近新增记录与库存一致。重复提交未改变 completedAt 或库存。无关账号确认返回 404。终态可读历史，发消息返回 409。这里验证的是请求卡单向交割。

### Edge 浏览器路径

`backend/test/auth-chat-browser.cjs` 使用另外三个测试账号。通过测试邮件及注册 API 建号，用页面登录。最初的 A/B 聊天交易使用预设库存及 API 创建、接受。独立的第二笔交易由 B 在卡牌详情弹窗添加 2 张并挂出 1 张，C 通过 POST /trades/requests 指定新批次，B 用页面 Accept、Save venue，C 和 B 依次点击 Received。地点是测试夹具。未通过 Nearby 寻找交易对象。

C 确认后页面显示等待另一方。B 首页为 9 / 2，C 为 0 / 1。B 确认后 B 为 8 / 1，C 为 1 / 0，A 仍为 0 / 1。数据库核对 B 新批次仅余 1 张，可交易数为 0。浏览器与 API 两组账号、初始库存不同，数字不能混用。没有验证真实 Google 登录、真实场所或普通新用户自主设置区域。

## 历史记录 · 2026-12-08

**总体结论：Blocked at Complete Trade。** 三个独立会话通过正式 API 从登录走到接受交易、聊天和首页，提交完成操作得到 400。没有将预置完成记录计作成交。

## 基线与环境

远端 sprint1 为 edd5d636d5206315692d671623d89b3c0748b580。桌面 hxin392 的安全与稳定性优化已提交为 735e55d，共同基线 04a621a。Git 元数据写入受限，远端对象读取到临时目录。测试使用两者的合并源码快照（普通目录，无额外 Git 仓库）。唯一冲突在 prepare-personal-db.cjs 的库存夹具，保留本地唯一语言/工艺组合、Import 套件和浏览器检查。组合源码已同步到桌面工作区；Git HEAD 仍为 735e55d，分支历史待人工合并。未自动提交或推送。两份原有未跟踪文档未修改。

数据库均在 localhost:5432。业务、Trade/Items 回归及性能使用 action_dragon_personal_test_57516b5e3512。另一次夹具、Bruno 及浏览器复验使用 action_dragon_personal_test_870f7f513ec4。两库均为本轮新建并应用 6 个迁移，开发库未重置。仅预置账号、地区、位置同意和卡目录，主业务链的库存、意向、交易状态和消息通过 API 产生。

| 环节                   | 实测证据                                                                                                                                          | 结果                              |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------- |
| Login                  | A/B/C 各用独立邮箱和密码登录，三个 Cookie 分别通过 /auth/me 核对数据库 UUID                                                                       | Pass                              |
| Collection / Items     | B 新增两批库存，将第一批从 2 改到 3，归档第二批。数据库保留归档时间，B 列表只剩第一批；A/C 列表为空，编辑、归档 B 的批次均为 404                  | Pass                              |
| 收藏夹管理             | 当前 Sprint 通过 Items 选择或自动创建收藏夹。Nora 确认独立 CRUD 不纳入验收                                                                        | Out of Scope                      |
| Wishlist / Nearby      | A 添加 B 所持卡牌到 Wishlist，C 的意向列表为空。A 匹配到 B 的批次，可交易 1 张                                                                    | Pass                              |
| Trade Request / Accept | A 发起后状态 PENDING，匹配仍可用 1 张。B 接受后读回 ACCEPTED，唯一可用副本从匹配中消失。C 读取交易详情为 404                                      | Pass                              |
| Chat                   | A/B 各发送一条消息，B 重新登录后读回两条且顺序正确；消息 ID 在数据库关联到同一笔交易。C 读写历史均为 404                                          | Pass                              |
| Complete Trade         | B 对同一笔已接受交易 PATCH status=COMPLETED 得到 400。A 读回 ACCEPTED。当前仅支持 ACCEPTED、DECLINED、CANCELLED 三种指令                          | Blocked                           |
| Home Dashboard         | 完成操作被拒后，A/B/C 的 totalCards 为 0/3/0，openRequests 为 1/1/0，recentItems 长度为 0/1/0。B 的归档批次未计入。成交后库存交割及关闭统计仍受阻 | Pass（接受态）；Blocked（完成态） |

## 本轮补测：默认收藏夹

独立库 action_dragon_personal_test_0ff2afccb693，使用真实密码登录和 POST /api/items。仅用数据库夹具准备多收藏夹、归档和已知创建日期。独立 CRUD 为 Out of Scope。Complete Trade 由 Huanyu 跟进，本轮未复跑上轮验收。

| 条件                                  | 观察                                                                                                       | 结果                         |
| ------------------------------------- | ---------------------------------------------------------------------------------------------------------- | ---------------------------- |
| 空账号省略 collectionId               | 首添返回 201，创建 My collection 并关联库存。重复添加同一批次返回 200，沿用同一 ID、数量 1→2，仍只有一个夹 | Pass                         |
| 存在多个活动夹和更早的归档夹          | 省略 ID 选最早创建的活动夹。明确指定本人的另一个活动夹则使用指定夹，原批次数量 2→3                         | Pass                         |
| B 添加与 A 相同的卡；A 指定不可用的夹 | A/B 得到不同默认夹，各自列表只见自己的批次。显式指定 B 的夹、本人的归档夹、不存在的 UUID 均返回 404        | Pass                         |
| 仅有一个归档夹                        | 名称为 Old binder 时创建 My collection 返回 201；归档夹已叫 My collection 时返回 500                       | Pass / Fail，取决于旧夹名    |
| 首次并发写入                          | 五轮各 10 个不同批次，按轮入库 10/1/1/1/1。每轮只建 1 个默认夹。共 14 个 201、36 个 500                    | 唯一性 Pass；请求完整性 Fail |

[实际响应与落库计数](scale-evidence-0ff2afccb693.json) · [新增测试](../backend/test/default-collection-checks.cjs)

## 回归证据

- Trade HTTP 全套 15/15，包括此前失败的 12 项。Items HTTP 全套 11/11。共 26/26。覆盖并发重复请求、最后一张的竞争、竞态状态覆盖、角色、分页、库存约束和归档。
- 第二个独立库的 Auth / Cards / Import / Trade 四套测试 30/30（包含同一组 Trade，不累计）；跨模块 HTTP 检查 80 项通过。
- Bruno verified 共 26 个请求和 26 个测试通过，包括签入、交易决策和本次新增的库存创建 201、更新 200、软归档 204。创建后传递真实 ID。
- Edge 无头浏览器在正式页面验证三账号登录及 Home、A/B 互发与轮询、刷新后 SQL 持久化、C 的限制、切换会话和登出停止流量。此独立浏览器夹具准备了交易；上表的 Nearby → Request → Accept 来自另一条真实 API 链。未将该浏览器覆盖描述为全页面交易验收。

## 复验入口

后端构建后，从 backend 运行 test/prepare-personal-db.cjs，设置 BRU_CLI 和 PLAYWRIGHT_MODULE 为本机 CLI 与 playwright-core 路径。脚本每次创建新库。单独运行 test:trades、test:items 时必须显式指定新建专用库和 NODE_ENV=test。完成验收的关闭条件是实际完成接口与结算规则交付后，在同一笔交易验证唯一结算、库存归属、交易状态及双方 Home。

## 桌面工作区文件清单（相对 735e55d）

- backend/package.json
- backend/src/modules/items/dto/bulk-trade.dto.ts
- backend/src/modules/items/dto/list-items.dto.ts
- backend/src/modules/items/dto/update-item.dto.ts
- backend/src/modules/items/items.controller.ts
- backend/src/modules/items/items.service.ts
- backend/src/modules/matching/matching.service.ts
- backend/test/items.http.spec.ts
- backend/test/mvp-http.cjs
- backend/test/trades.http.spec.ts
- bruno/planned/archiveItem.bru
- bruno/planned/updateItem.bru
- bruno/planned/updateTrade.bru
- bruno/README.md
- bruno/verified/acceptTrade.bru
- bruno/verified/archiveItem.bru
- bruno/verified/cancelTrade.bru
- bruno/verified/declineTrade.bru
- bruno/verified/environments/Local.bru
- bruno/verified/items.bru
- bruno/verified/logout.bru
- bruno/verified/ownedItem.bru
- bruno/verified/updateItem.bru
- docs/api-contract.md
- docs/e2e-test-report.md
- docs/integration-report.md
- docs/known-issues.md
- docs/performance-report.md
- frontend/src/api/trades.ts
- frontend/src/components/RequestTradeButton.tsx
- frontend/src/pages/nearby/NearbyPage.tsx
- h3-test/h3.js
- h3-test/hash.js
- h3-test/package.json
- README.md
