# HTTP API 合同

根路径为 `/api`。Sprint 2 个人资料与位置接口以 `/users/me` 系列为准。成功响应描述 data 字段，除 204 外统一包装为 `{data,message}`。

## 通用规则

- 请求及响应为 JSON，字段用 camelCase，标识为 UUID，时间为 UTC ISO 8601。价格以十进制字符串传输。
- 浏览器请求使用 `credentials: "include"`。服务端从 HttpOnly Cookie `actiondragon.access_token` 验证 JWT。私有路由必须标注 `@Auth()`，身份由 `@CurrentUser()` 取得，`@Public()` 用于公开例外。
- 支持游标的列表默认 `limit=50`、最大 100，分页返回 `{items,nextCursor}`，末页游标为 null。业务列表使用不透明 cursor；消息历史用 before。DTO 拒绝未知属性和越界数量。
- 读取/更新成功 200，创建 201，删除/归档 204。400 参数错误，401 未认证，404 资源不存在或无权知道其存在，403 已知资源操作无权，409 重复或状态/库存冲突。统一错误体 `{statusCode,message}`，message 可为字符串或校验信息数组。健康检查数据库不可用返回 503。
- 仅自己的资料可包含登录邮箱，所有响应禁止输出 passwordHash。公开用户引用只含 id、displayName 和可选 avatarUrl。

## 接口清单

以下路径以 `/api` 为前缀。已实现仅表示 Controller 已注册，不代表普通用户已通过 UI 验收。Planned 尚未注册，Out of Scope 为本期范围外。¹ 需要数据库用户 UUID。示例及测试覆盖见[集成报告](integration-report.md)。

| 负责人         | 方法及路径                           | 权限     | 实际状态     | 请求                                                                            | 成功响应 data                                                      |
| -------------- | ------------------------------------ | -------- | ------------ | ------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| 公共           | `GET /health`                        | 公开     | 已实现       | 无                                                                              | 200 {status:"ok",database:"connected"}，连库 SELECT 1              |
| Pony           | `POST /auth/signup/start`            | 公开     | 已实现       | {email}，非 Gmail 邮箱                                                          | 202 {message,expiresInSeconds,resendAfterSeconds}，发送 6 位验证码 |
| Pony           | `POST /auth/signup/complete`         | 公开     | 已实现       | {email,code,displayName,password,ageConfirmed}，ageConfirmed 必须为 true        | 201 Session，写 HttpOnly Cookie                                    |
| Pony           | `POST /auth/login`                   | 公开     | 已实现       | {email,password}                                                                | 200 Session，写 HttpOnly Cookie                                    |
| Pony           | `POST /auth/google`                  | 公开     | 已实现       | {credential,ageConfirmed?}，credential 为 Google 按钮返回的 ID token            | 200 Session，写 HttpOnly Cookie                                    |
| Pony           | `POST /auth/password/start`          | 公开     | 已实现       | {email}，非 Gmail 邮箱                                                          | 202 {message,expiresInSeconds,resendAfterSeconds}，发送 6 位验证码 |
| Pony           | `POST /auth/password/complete`       | 公开     | 已实现       | {email,code,password}                                                           | 200 Session，写 HttpOnly Cookie                                    |
| Pony           | `GET /auth/me`                       | 会话     | 已实现       | 无                                                                              | 200 Session，从 users 表读取                                       |
| Pony           | `POST /auth/logout`                  | 公开     | 已实现       | 无                                                                              | 200 {ok:true}，清 Cookie                                           |
| hxin392        | `PATCH /users/me`                    | 本人     | 已实现       | {displayName}                                                                   | 200 Session，更新本人昵称                                          |
| Hardian        | `GET /users/me/location`             | 本人     | 已实现       | 无                                                                              | 200 LocationSettings                                               |
| Hardian        | `PATCH /users/me/location`           | 本人     | 已实现       | areaId?, locationOptIn?                                                         | 200 LocationSettings，启用共享须已选区域                           |
| Pony           | `GET /cards/search`                  | 公开     | 已实现       | q?, oracleId?, setCode?, cursor?, limit?；前两项至少一项                        | 200 Page<CardPrinting>，卡名与版本分组查询共用                     |
| Nora           | `GET /collections`                   | 本人     | Out of Scope | cursor?, limit?                                                                 | 200 Page<Collection>，活动收藏夹                                   |
| Nora           | `POST /collections`                  | 本人     | Out of Scope | name, description?                                                              | 201 Collection                                                     |
| Nora           | `GET /collections/:id`               | 本人     | Out of Scope | 本地收藏夹 ID                                                                   | 200 Collection                                                     |
| Nora           | `PATCH /collections/:id`             | 本人     | Out of Scope | name?, description?                                                             | 200 Collection                                                     |
| Nora           | `DELETE /collections/:id`            | 本人     | Out of Scope | 无                                                                              | 204 归档；活跃请求冲突规则 Pending                                 |
| Nora           | `GET /items`                         | 本人     | 已实现       | tradeableOnly?, setCode?, finish?, condition?, cursor?, limit?                  | 200 Page<ItemWithCard>                                             |
| Nora           | `GET /items/:id`                     | 本人     | 已实现       | 批次 ID                                                                         | 200 ItemWithCard; 别人的、已归档或不存在返回 404                   |
| Nora           | `POST /items`                        | 本人     | 已实现       | cardId、quantity；可选字段见下文                                                | 201 新建或 200 累加，均返回 ItemWithCard                           |
| Nora           | `PATCH /items/:id`                   | 本人     | 已实现       | cardId、可变属性、数量、交换数量、印次已确认、组牌中或购入价与币种（null 清空） | 200 ItemWithCard；冲突规则见下文，均为 409                         |
| Nora           | `DELETE /items/:id`                  | 本人     | 已实现       | 无                                                                              | 204 归档；有已接受交易时 409                                       |
| Pony           | `GET /wishlist`                      | 本人     | 已实现¹      | cursor?, limit?                                                                 | 200 Page<WishlistItem>                                             |
| Pony           | `POST /wishlist`                     | 本人     | 已实现¹      | oracleId 或 cardId 二选一，quantity?                                            | 201 新建或 200 累加；WishlistItem                                  |
| Pony           | `DELETE /wishlist/:id`               | 本人     | 已实现¹      | 条目 ID                                                                         | 204                                                                |
| Pony           | `POST /import/decklist/preview`      | 本人     | 已实现¹      | {text}，限制同导入                                                              | 200 {lines}，每行的匹配结果、原因或建议卡名，只读不写入            |
| Pony           | `POST /import/decklist`              | 本人     | 已实现¹      | {text}，最多 20000 字符、250 行卡牌                                             | 200 {addedCount,rows,skipped:[{line,reason}]}，导入本人 Wishlist   |
| Hardian        | `GET /areas`                         | 会话     | 已实现       | q?, limit?                                                                      | 200 Area[]，按区域或城市查询                                       |
| Hardian        | `GET /areas/:id`                     | 会话     | 已实现       | 区域 UUID                                                                       | 200 Area，不存在返回 404                                           |
| Huanyu         | `GET /venues`                        | 公开     | 已实现       | areaId?, cursor?, limit?                                                        | 200 Page<Venue>，仅启用地点                                        |
| Hardian / Nora | `GET /trades/matches`                | 本人     | 已实现¹      | wishlistItemId?, radiusKm?, cursor?, limit?                                     | 200 Page<Match>，区域授权和可交换库存                              |
| Pony           | `GET /trades/matches/counts`         | 本人     | 已实现¹      | radiusKm?                                                                       | 200 {radiusKm,counts}，每个心愿项的匹配数，供心愿单标记            |
| Huanyu         | `GET /trades/requests`               | 交易双方 | 已实现¹      | direction? (incoming/outgoing), status?, cursor?, limit?                        | 200 Page<Trade>                                                    |
| Huanyu         | `POST /trades/requests`              | 本人     | 已实现¹      | {itemId} 或 {items: [{itemId, quantity}]}                                       | 201 Trade，状态 PENDING、venue=null                                |
| Huanyu         | `GET /trades/requests/:id`           | 交易双方 | 已实现¹      | Trade UUID                                                                      | 200 Trade, 400 invalid ID, 401, 404 missing or not a party         |
| Huanyu         | `POST /trades/requests/:id/reports`  | 交易双方 | 已实现       | {reason}                                                                        | 201，同一人在同笔交易重复提交相同原因只记录一次                    |
| Huanyu         | `PUT /trades/requests/:id/block`     | 交易双方 | 已实现       | 无                                                                              | 200，屏蔽交易对方，返回当前屏蔽状态                                |
| Huanyu         | `DELETE /trades/requests/:id/block`  | 交易双方 | 已实现       | 无                                                                              | 200，仅解除本人设置的屏蔽                                          |
| Huanyu         | `PATCH /trades/requests/:id`         | 交易双方 | 已实现¹      | {status} 或 {venueId}                                                           | 200 Trade，保存状态或公共见面地点                                  |
| Haixiang       | `GET /dashboard/summary`             | 本人     | 已实现¹      | 无                                                                              | 200 Dashboard，按本人两种参与角色统计活跃交易                      |
| Haixiang       | `GET /trades/requests/:id/messages`  | 交易双方 | 已实现¹      | before?, limit?                                                                 | 200 Page<Message>，页内正序                                        |
| Haixiang       | `POST /trades/requests/:id/messages` | 交易双方 | 已实现¹      | 仅 {content}                                                                    | 201 Message；仅共享状态 ACCEPTED 可发送                            |

## 卡牌搜索与心愿单

`GET /api/cards/search` 为公开路由。q 按名称做不区分大小写的部分匹配，去除首尾空格后为 3–100 字符（2026-12-15 团队确定：名称索引按三字母组匹配，更短的词只能扫描整张表；因此 Ow、Ox、X 这三个不足 3 字符的名字无法按名称搜到）；setCode 为 2–8 位字母或数字，不区分大小写。只传 q 时按 name、setCode、collectorNumber、id 排序。传 oracleId 时只返回这张卡的全部印刷，按 releasedAt 从新到旧排序，日期未知的排在最后，供卡牌详情页列出版本。两个参数都缺少、q 不足 3 个字符、oracleId 不是 UUID 或游标无效时返回 400。

setName、typeLine、manaCost、oracleText、rarity、releasedAt 来自 Scryfall 导入，缺失时为 null，finishes 缺失时为 []。releasedAt 是日期，传输为 UTC 零点的 ISO 时间。开发种子的 504 张卡只有基础字段，完整字段需导入 Scryfall 数据，例如 `catalog-20.ndjson` 样例。价格字段暂不返回。

心愿单的三个接口都需要登录会话对应数据库用户，未登录时返回 401。POST 不能同时传 oracleId 和 cardId，卡牌不存在返回 404。同一用户对同一张卡的同一版本选择（任意版或同一 cardId）只保留一行：再次添加时数量累加并返回 200，累加后超过 99 返回 409。返回的 card 含 name、imageUrl、setCode、collectorNumber；任意版的 setCode 和 collectorNumber 为 null，图片取该卡的一张代表印刷。删除他人或不存在的条目统一返回 404。

## 卡组导入

`POST /api/import/decklist` 需要登录会话对应数据库用户，未登录返回 401。请求体只接受 `{text}`：空白文本、超过 20000 字符或带其他字段返回 400，可识别的卡牌行超过 250 行也返回 400。成功固定返回 200，即使一张卡都没导入。

- 解析：每行为“数量 卡名”，数量可写 `4`、`4x` 或省略（按 1 张）。可在卡名后带系列代码和收藏编号，例如 `1 Lightning Bolt (M10) 146` 或 `[M10]`，以及 Moxfield 的 `*F*`、`*E*` 标记和 `#标签`。识别 Deck、Sideboard、Commander、Companion、Maybeboard 分区标题和 MTGO 的 `SB:` 前缀；空行、`//` 与 `#` 注释和 Arena 的 About 块直接忽略，不计入 skipped。所有分区的卡都会导入。
- 匹配：卡名不区分大小写，先找完全同名的卡；找不到时按正面名匹配，例如 `Bonecrusher Giant` 对应 `Bonecrusher Giant // Stomp`。同名的衍生物、艺术卡等非套牌卡只在没有其他同名卡时使用。没写系列代码的行加入“任意版本”（cardId 为 null）；写了系列代码的行加入该版本，同一系列有多个版本且没写编号时取编号最小的一个。
- 写入：规则与 `POST /wishlist` 相同，同一张卡的同一版本选择累加到已有行，任何一行都不超过 99 张。所有写入在一个事务里完成。
- 返回：addedCount 是加入心愿单的总张数（`4 Lightning Bolt` 计 4）。rows 列出这次新建或累加的心愿单行，按各行第一次出现的行号升序，每个元素含 oracleId、cardId（任意版本为 null）、name（卡牌库中的名称）、status、lines、added、quantity：status 为 `new` 表示心愿单原来没有这张卡的这种版本选择、新建了一行，为 `merged` 表示累加到已有行；lines 是加进这一行的行号，同一张卡写在多行（如主牌和备牌）时有多个；added 是这次加的张数，quantity 是导入后的张数，导入前的张数为 quantity − added。没有任何行导入时 rows 为空数组。skipped 按行号（从 1 开始）升序列出没导入的行，reason 为可直接显示的英文说明，目前有：`Quantity must be between 1 and 99`、`No card name`、`Card name is longer than 200 characters`、`No card named "…"`、`No printing of "…" in SET #编号`、`Several different cards are named "…"; add a set code`、`Your wishlist can hold at most 99 copies of "…"`。
- 预览：`POST /api/import/decklist/preview` 的登录、请求体和行数限制与导入相同，用同样的规则解析和匹配，但不写入任何数据。lines 按行号升序，每个元素含 line、quantity、name、section（main、sideboard、commander、companion、maybeboard）、oracleId、cardId、setCode、setName、collectorNumber、imageUrl、reason、suggestion。匹配成功的行 reason 为 null，name 为卡牌库中的名称；任意版本的 cardId、setCode、setName、collectorNumber 为 null，imageUrl 取代表印刷。读不出的行 quantity 和 name 为 null；读出但没匹配上的行保留写下的数量和卡名。reason 与导入的 skipped 相同，但预览不检查 99 张上限。suggestion 是给没匹配上的行建议的卡名，其他行为 null：卡名拼错时取卡牌库中编辑距离最近的卡名（允许约每 4 个字母错 1 个，不建议衍生物、艺术卡等不能放进卡组的牌，“A // B” 也比对正面名称）；写明的版本不存在但卡名只对应一张牌时为该卡名；没有足够接近的名称时为 null。导入接口不计算建议。空行、注释和分区标题不出现在 lines 中。
- 修正行：Review 步骤修正、跳过或恢复一行时，前端只改写该行文本（采用建议或搜索结果时写成 `数量 卡名`，保留 `SB:` 前缀；跳过时清空该行，行号不变），再预览整段文本；导入发送最后一次预览的文本，服务端不保存预览状态。
- HTTP 集成测试在 `backend/` 运行 `npm run test:import`；解析与匹配的单元测试在 `src/modules/import/`。

## 收藏列表

`GET /api/items` 返回本人未归档收藏夹中的未归档批次，按 createdAt、id 倒序游标分页，含关联 card 以及 printingConfirmed、inDeck。可选 tradeableOnly（tradeQuantity > 0）、setCode（大小写不敏感）、finish、condition；limit 1–100，默认 50，cursor 为上页 nextCursor。collectionId 筛选待 `GET /collections` 实现后加入。Collection 使用 getItems() 解包 data 后读取 items。Dashboard 与 Collection 使用同一会话 UUID，统计可直接比对。Nora 已确认独立收藏夹 CRUD 为本 Sprint 的 Out of Scope。

## 交易、位置与首页

`GET /api/trades/requests` 已实现。登录用户可传 `direction=incoming`（本人是持卡人）或 `direction=outgoing`（本人是请求人）；省略时列出本人参与的全部请求。可叠加 `status` 筛选，按 `createdAt`、`id` 倒序排列。默认每页 50 条，`limit` 范围为 1–100。返回 `data.items` 和 `data.nextCursor`；使用相同筛选条件并传入上一页的 `nextCursor` 作为 `cursor` 即可继续，末页游标为 `null`。

`GET /api/trades/matches` 按当前账号的心愿单筛选，要求双方授权且已选区域。请求人未授权或未选区域返回 403。Profile 区域设置尚无完整用户入口，不能据此宣称普通账号已能端到端匹配。radiusKm 为 1–100 的整数，默认 25。limit 为 1–100，默认 50。按 itemId 升序分页，cursor 为上页 nextCursor。可用 wishlistItemId 限定本人的心愿项。距离取区域中心间的区间，tradeQuantity 已扣除已接受请求。activeRequestId 为当前请求人对此库存的 PENDING 或 ACCEPTED 请求 ID，无活跃请求时为 null。

`GET /api/trades/matches/counts` 与上述列表使用同一套授权、距离和库存规则，radiusKm 同样为 1–100，默认 25，不接受其他参数。返回 `{radiusKm, counts}`，counts 以本人心愿项 ID 为键，值等于带该 wishlistItemId 时列表的总条数；没有匹配的心愿项不出现在 counts 中。请求人未授权或未选区域时同样返回 403。

`POST /api/trades/requests` 已实现。登录会话须对应数据库用户，请求体支持 `{itemId}`（一张）或 `{items: [{itemId, quantity}, ...]}`。一笔请求只涉及同一卡主，每个库存批次只能出现一次，张数为 1–9999 的整数。列表、详情和写入响应的 `items` 按提交顺序列出每个批次的名称、印次 ID、工艺、品相、语言和张数。顶层 itemId、cardName 和 quantity 保留首个批次的信息。成功返回 201，交易初始为 `PENDING`，地点为空。请求自己的批次返回 400；批次不存在、批次或收藏夹已归档返回 404；剩余可交换数量不足或同一请求人对同一批次已有活跃请求返回 409。待响应请求不占用库存，已接受的请求按每个批次的请求张数占用库存。隔离库回归入口见[集成报告](integration-report.md)。

附近匹配的每个批次带有 `unitPriceUsd`、`priceObservedAt` 和 `reviewKey`。玩家核对卡片后，客户端将对应的 `reviewKey` 随每个 `{itemId, quantity}` 提交。如果卡主、卡片详情或参考价与核对时不同，服务端返回 409，整笔请求回滚。旧客户端仍可省略此字段。

交易摘要的每行另含 `setName`、`setCode`、`collectorNumber`、`catalogLanguage`、`printingConfirmed`、`unitPriceUsd`（每张美元参考价，十进制字符串或 null）和 `priceObservedAt`（目录价格记录时间或 null）。创建请求时按该印次和工艺保存 Scryfall 价格。未确认印次、未知工艺、语言不匹配或对应报价缺失时返回 null。迁移前的待处理请求在升级时保存首次摘要，旧的已接受或已结束交易不补写历史价格。

待接受时卡主撤回印次确认，相关明细会标记 printingChanged，显示当前印次确认状态，撤回期间不显示旧报价。详情的 printingReview 返回 revision 和双方的复核状态；双方分别 PATCH 同一请求，发送 `{reviewRevision: revision}` 确认当前摘要。双方复核完成后卡主才能接受，过期版本和提前接受均返回 409。再次撤回或恢复印次确认后，双方需要复核新版摘要。附近匹配列表返回系列名、系列代码、收藏编号、工艺、品相、语言和印次确认状态；组牌中的批次不计入匹配列表或数量，也不能新建请求或接受待处理请求。

举报和屏蔽的对象由服务端根据交易双方确定。举报原因支持 `HARASSMENT`、`SUSPECTED_SCAM`、`MISREPRESENTED_CARD` 和 `INAPPROPRIATE_CONTENT`。交易详情的 `safety.blockedByYou` 表示当前用户设置了屏蔽，`safety.contactBlocked` 表示双方之间有屏蔽关系。有屏蔽关系时，双方不再互相匹配，发送新请求或聊天消息返回 409，历史交易和消息仍可查看。

PATCH /trades/requests/:id 的请求体只允许 status 和 venueId 二选一，缺少两者或同时提交返回 400。status 接受 ACCEPTED、DECLINED、CANCELLED 或 COMPLETED。PENDING 直接确认收货返回 409。

GET /venues 分页返回启用的公共地点，支持 areaId 和 UUID 游标。聊天不是选点的前置条件。任一方可在已接受且无人确认收卡时单独提交 {venueId}。地点对双方可见，停用或不存在的地点返回 404。地点更新不影响交易状态与库存。

PENDING 时卡主可接受或拒绝，请求人可取消。交易双方分别提交 COMPLETED 确认自己的交易，重试保留首次确认时间。共享 status 在两人均确认后变为 COMPLETED。列表、详情和更新响应的 viewerStatus 与 viewerCompletedAt 表示当前登录人的状态和确认时间，status 筛选仍按共享状态。双方均未确认时任一方可取消已接受请求；单方确认后暂时返回 409，最终取消规则待定。双方均确认时，在同一事务内将请求中的全部卡牌从卡主转给请求人。卡主各批次的在册数量和可交易数量按该批次的交易张数扣减，最后一张转出时归档原批次以保留交易记录。请求人的最早活跃收藏夹接收此卡，如无活跃收藏夹则创建。相同印次、工艺、品相和语言合并计数，收到的卡牌默认不挂出交易。单方确认和取消不转移卡片。非参与者返回 404。

列表和详情使用 `itemUnavailable` 标记暂时无法接受的待处理请求。当库存批次或收藏夹归档，或可交易数量已全部预留（含可交易数量为零）时，该字段为 `true`。请求保留 `PENDING` 状态，卡主仍可拒绝，请求人仍可撤回。此时卡主尝试接受会收到 409。库存恢复可用后，重新读取请求即可接受。其他交易状态的此字段为 `false`。

### 双方确认收卡（12 月 14 日）

以下以 A、B 表示交易双方，卡主或请求人都可以先确认。首页 Open Trades 按共享 `status` 统计。交易列表、详情及 PATCH 响应中的 `awaitingYourReceipt` 是当前登录人的布尔字段，仅当对方已确认且正在等待本人确认时为 true。首页后续的收卡待办可复用此条件。

| 已点击 Received | 列表与详情                                                                                                                                     | 该笔计入谁的 Open Trades | 收卡待办                 | 该笔计入谁的完成次数 |
| --------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------ | ------------------------ | -------------------- |
| 无人（已接受）  | 双方看到 Accepted，可在实际收卡后确认                                                                                                          | 双方各 1                 | 无人收到对方已确认的提醒 | 双方均为 0           |
| 仅 A            | A 看到 Receipt confirmed · Waiting for the other player；B 看到 Other player confirmed · Confirm when you receive your card，仍可点击 Received | 双方各 1                 | 仅 B                     | 双方均为 0           |
| A 和 B          | 双方看到 Completed                                                                                                                             | 双方均为 0               | 无                       | 双方各 1             |

验收时分别用卡主、请求人先确认各跑一遍。单方确认后，用双方账号按 `status=ACCEPTED` 查询时仍应找到该笔交易，按 `status=COMPLETED` 查询时均找不到。第一方重复提交不会增加次数、改变提醒对象或转移库存。第二方确认后，双方才可以在已完成列表中找到该笔交易。双方任一方重复确认均不会再次结算。

### 第 5 周交易安全设计草案（供团队和 Hardian 评审）

| 事项       | 拟议数据与操作                                                                                                                    | 验收场景                                                                                                               |
| ---------- | --------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| 聊天中举报 | `reports` 记录举报 ID、交易 ID、举报人、被举报人、原因及提交时间。仅交易参与者可提交，服务端从会话和交易确定双方身份。            | A 从与 B 的交易聊天举报，记录关联该笔交易和 B。其他用户无法为这笔交易提交举报。                                        |
| 聊天中屏蔽 | `blocks` 记录屏蔽者、被屏蔽者及创建时间，用户对唯一。从交易聊天屏蔽对方时验证参与身份；匹配及创建新请求时检查两个方向的屏蔽关系。 | A 屏蔽 B 后，双方的匹配列表都不再显示对方。即使持有旧的卡片链接，也无法在两人间新建请求。重复屏蔽只保留一条记录。      |
| 爽约次数   | 建议按交易记录明确提交的爽约标记，保存交易、标记人、被标记者和时间，以（交易、被标记者）去重。个人页独立统计爽约和已完成交易。    | 已接受交易的参与者可标记对方爽约。重复标记只计一次。未点击 Received 不自动产生爽约，两人的收卡确认仍是完成交易的条件。 |

第 6 周评分功能见 #178。`trade_ratings` 保存交易、评分人、被评分人、分数和提交时间，以（交易、评分人）保证每人每笔最多一条。仅当共享状态为 COMPLETED 后，双方才可互评。

评审时需确定屏蔽对已有交易聊天的影响，以及谁可以复核或撤销爽约标记。举报、屏蔽和爽约的接口及数据库迁移分别在周三、周四的实现任务中交付。

区域选择与授权独立。附近匹配使用公开区域中心计算距离段，精确版本比较 cardId，任意版本比较 oracleId。响应不含个人坐标、私人收藏价格或邮箱。

首页 totalCards 是当前用户未归档收藏夹内未归档批次 quantity 的和。recentItems 按 createdAt、id 倒序取最近 5 项，元素含 id、cardName、imageUrl、quantity、createdAt。openRequests 统计自己作为任意一方的 PENDING 和 ACCEPTED 请求。空集返回 0 和 []。单方确认不改变双方的 openRequests 或 totalCards。第二方确认后，该笔不再计入双方的 openRequests，卡主 totalCards 减 1，请求人加 1。重复确认不会重复结算。

## 聊天验收合同

- GET/POST 均验证当前登录者是交易双方之一。匿名 401，对无关账号和不存在交易统一 404。HTTP 层限定交易参与者、拒绝代传 senderId，分页锚点限定在当前交易。
- GET 在指定 tradeRequestId 内按 (createdAt,id) 倒序取最新 limit 条，响应中的 items 按正序显示。before 是上一页最旧元组的不透明游标，查严格更早记录。每条含 id, tradeRequestId, senderId, content, createdAt。
- POST 仅接受普通文本 content，先 Unicode trim，再按 Unicode 码点校验 1–2000。senderId 来自认证上下文，写入成功后返回数据库记录。按共享状态判断，仅 ACCEPTED 可发、终态可读，发送事务使用 READ COMMITTED 和 FOR SHARE 锁定参与者可见的交易行，读取状态后写入 messages，直到提交才释放锁；非 ACCEPTED 返回 409。已完成交易仍可读取历史。
- 页面每 3 秒刷新当前交易的新消息；跟进分页直到追上已见记录，按 id 去重并保留已载入历史。切换交易/账号或卸载时中止请求、清理上一用户状态。发送失败保留输入，发送中防止重复点击。
- A/B/C 测试身份已用于真实 HTTP 测试，包括发送、越权、分页、伪造 senderId、正文校验、终态与并发取消。前端轮询及正式 Google 登录属于独立验收范围。

## 个人资料与位置（Sprint 2）

- `GET /auth/me` 读取当前账号。`PATCH /users/me` 只接受 JSON `{"displayName":"  Maya Chen  "}`。服务端去除首尾空白后校验 1–80 个字符，成功返回 `200` 和更新后的 Session，例如 `{"data":{"id":"<本人 UUID>","email":"maya@example.test","displayName":"Maya Chen","avatarUrl":null},"message":"ok"}`。
- 用户 ID 取自已验证的 JWT。缺少会话、会话失效或账号不存在返回 401。缺少昵称、空白、非字符串、超长或携带额外字段（包括 id、userId、email 和 locationOptIn）返回 400。重复提交同一有效昵称返回 200。更新不会改变区域和位置共享设置。
- `GET /users/me/location` 读取当前区域与授权状态。`PATCH /users/me/location` 只更新提交的位置字段。清除区域传 `areaId: null`，同时须确保共享已关闭。区域不存在或未选区域开启共享返回 400。
- `GET /areas` 需要会话。q 最多 100 字符，limit 为 1–50，默认 20。返回数组，按城市与名称排序。只有带区域的账号可在 Profile 中开启共享，区域在 Profile 的 Area Picker 中选择。
- 可在独立测试数据库运行 `npm run test:auth` 验证改名、会话、首页、账号隔离与位置回归。Bruno 的 `updateProfile` 在登录后使用测试账号执行。

## 登录与身份

12 月 4 日起登录由 Pony 负责，内存中的演示账号 user-a / user-b 已移除。所有登录方式都把 users.id 写入 JWT 的 sub，私有接口直接使用该 UUID。users 表的改动（password_hash 可空、google_sub、email_verified_at、email_verifications 表）由 Hardian 评审。

- Google：前端用 Google Identity Services 按钮取得 ID token，`POST /auth/google` 用 `google-auth-library` 校验签名、有效期和受众（`GOOGLE_CLIENT_ID`），并要求 Google 已确认邮箱。先按 google_sub 查找账号；找不到时按邮箱查找并绑定 google_sub；仍找不到则新建账号，昵称取 Google 名称，头像取 Google 头像，无密码。同一邮箱已绑定其他 Google 账号时返回 409。服务器未配置 `GOOGLE_CLIENT_ID` 时返回 503。
- 邮箱注册（非 Gmail）：`signup/start` 对 gmail.com、googlemail.com 返回 400 并提示改用 Google。验证码为 6 位数字，10 分钟内有效，只保存 HMAC 哈希；新验证码使旧验证码失效；同一邮箱 60 秒内重复请求或一小时超过 5 次返回 429。已注册的邮箱收到“请直接登录”的邮件而不是验证码，响应与未注册时相同，避免暴露注册情况。`signup/complete` 校验验证码，错误时提示剩余次数，满 5 次作废；验证码过期、已用或被取代返回 400；邮箱已被注册返回 409。昵称 1–80 字符，密码 8–128 字符，用 Node scrypt 存为 `scrypt:salt:hex`。
- 找回密码（2026-12-15 团队同意，仅限邮箱密码账号）：`password/start` 与 `signup/start` 的规则相同（Gmail 返回 400，10 分钟有效，60 秒内重复或一小时超过 5 次返回 429），但两种验证码分开保存和计数，不能混用。没有密码的邮箱（未注册或仅用 Google 登录）收到说明邮件而不是验证码，响应相同，避免暴露注册情况。`password/complete` 校验验证码后保存新密码、清除该邮箱的登录失败计数并直接登录；验证码错误、过期、已用或被取代返回 400，满 5 次作废。新密码 8–128 字符。JWT 不保存在服务端，所以其他设备上已有的登录会保留到 Cookie 中的 JWT 过期（默认 7 天）。
- 年满 18 岁确认（2026-12-15 团队同意）：只在新建账号时要求，确认时间写入 users.age_confirmed_at。`signup/complete` 缺少 `ageConfirmed: true` 时返回 400，验证码不受影响。`POST /auth/google` 只有在需要新建账号且缺少 `ageConfirmed: true` 时返回 403，前端让用户勾选后用同一 credential 重试；已有账号登录不受影响，也不补问。
- 邮箱密码登录：邮箱不区分大小写。密码错误、账号不存在或仅有 Google 登录统一返回 401 “Email or password is incorrect”。同一邮箱 15 分钟内失败 10 次后返回 429（计数保存在单个 API 进程内存中）。
- 邮件：配置 `SMTP_URL`（例如 `smtp://user:pass@host:587`）和可选的 `MAIL_FROM` 后通过 SMTP 发送；开发和测试环境未配置时把邮件内容打印到 API 日志，生产环境未配置时返回 503。
- `GET /auth/me` 从 users 表读取 Session；sub 不是 UUID 或用户已删除时返回 401。HTTP 集成测试在 `backend/` 运行 `npm run test:auth`，Google 校验和发信使用测试替身。

## 字段类型与数据映射

标识为 UUID 字符串，时间为 ISO 字符串，计数和数量为整数，Page 的 nextCursor 为 string 或 null。未实现条目的下列形状是前端对接草案。未确认的归档、库存及导入冲突处置为 Pending Confirmation。

| 视图                        | 字段与来源                                                                                                                                                                                                                                                                                                                         |
| --------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Session / LocationSettings  | Session 仅含 id、email、displayName 和可空的 avatarUrl。LocationSettings 仅含可空的 areaId 和布尔值 locationOptIn。公开用户引用不包含邮箱。                                                                                                                                                                                        |
| CardPrinting / WishlistItem | 卡牌 13 个字段见[团队公共类型](../frontend/src/types/api.ts)，映射 card_catalog 的同名 snake_case 列。WishlistItem 含 id、oracleId、cardId（可空）、quantity、createdAt 和目录展示 card；数据库缺少代表印刷时 Service 允许 card 为 null。                                                                                          |
| Collection / Item           | Collection 含 id、name、description（可空）、createdAt、updatedAt。Item 含 id、collectionId、cardId、quantity、tradeQuantity、printingConfirmed、inDeck、finish、condition、language（可空）、purchasePrice、currency（成对可空）、createdAt。均映射对应业务表；购入价为十进制字符串。                                             |
| Area / Venue / Match        | Area 含 id、name、city、latitude、longitude，坐标为区域中心。Venue 含 id、areaId、name、address。Match 含 itemId、cardId、cardName、公开 owner、areaName、distanceBand、tradeQuantity，不回传个人坐标。distanceBand 取 under 500 m、500 m – 2 km、2–5 km、5–10 km、10–25 km、over 25 km 之一，与 Figma 的 Within 档位一致          |
| Import                      | addedCount 为加入心愿单的总张数，rows 为新建（new）或累加（merged）的心愿单行及其行号、本次张数和导入后张数，skipped 元素含行号 line（从 1 开始）与可直接显示的 reason，按行号升序。预览的 lines 每行含行号、数量、卡名、分区、匹配的 ID 与版本信息、图片，或没匹配上的原因与建议卡名，字段见“卡组导入”。                          |
| Trade                       | id、requester、owner、itemId、cardName、quantity、status、viewerStatus、awaitingYourReceipt、itemUnavailable、venue、createdAt、respondedAt、completedAt、viewerCompletedAt。双方为公开用户。venue 为 {id,name,address} 或 null。canSelectVenue、canCancel 为当前用户的选点和取消权限。响应与完成时间可空。cardName 取自请求快照。 |
| Dashboard / Message         | [个人公共类型](../frontend/src/types/personal.ts)列出每个字段。首页聚合在同一快照内完成。消息的 id、tradeRequestId、senderId、content、createdAt 分别映射 messages 的五列；后端生成 id 与时间。                                                                                                                                    |

## Integration Issues

- Trades 读取 direction 和 cursor，Chats 仍分页列出本人交易。Chat 深链及状态刷新使用 `GET /trades/requests/:id` 一次读取对方、卡名和状态；无权或不存在均为 404。Home 统计双方参与的 PENDING、ACCEPTED 请求。PATCH 支持处理 PENDING 请求、确认完成及取消已接受的请求。

- Pony 的卡牌详情与印刷列表均已通过 search 的 oracleId 模式工作。旧草案中的独立 GET /cards/:id、GET /cards/:id/printings 已被此方案替代，不计入服务端路由。卡牌日期采用当前 UTC 零点 ISO 格式，未承诺价格字段。
- Wishlist Service 允许空的 card，现有前端 WishlistItem 将 card 声明为必填对象。Pony 需统一空值处理。
- Trade 列表当前没有 latestMessage 或 latestMessageAt。聊天历史可单独读取，聊天列表摘要由 Huanyu 对接。当前仅 ACCEPTED 允许参与者发消息；其他状态返回 409，非参与者返回 404。单方确认后共享状态仍为 ACCEPTED，双方确认后转为 COMPLETED。
- `POST /items` 接受 cardId（UUID）、quantity（1–9999）；可选 collectionId、tradeQuantity（0–quantity）、condition、finish、language、printingConfirmed、inDeck、purchasePrice（数字字符串）和 currency（3 字符，购入价与币种成对提供）。collectionId 为可选扩展字段。显式传入时必须属于当前用户且未归档，其他用户的、已归档或不存在的 ID 均返回 404。省略时按 createdAt 升序使用本人的第一个未归档收藏夹； 没有活动夹时创建 My collection；同一账号并发首次写入只会建出一个，其余请求使用它。唯一的 My collection 已归档时返回 409。相同收藏夹、印次、工艺、品相、语言的活动批次累加数量并返回 200，新批次返回 201；均包含 card。无会话返回 401，非法数量或价格组合返回 400，卡牌或可用收藏夹不存在返回 404。所有 items 接口按会话 UUID 隔离。
- `PATCH /items/:id` 只改传入的字段；language、purchasePrice、currency 传 null 表示清空，购入价与币种按修改后的结果成对校验。只降低 quantity 时 tradeQuantity 随之降到 quantity。空 body 返回 400；非本人、已归档或卡牌不存在返回 404；改成本人已有的同一印次、存在已接受交易时修改 cardId/finish/condition/language、或 tradeQuantity 低于已接受交易数，均返回 409。与 trades 接受请求使用同一行锁（FOR NO KEY UPDATE）。
- `DELETE /items/:id` 归档并返回 204；存在已接受交易时返回 409。待处理请求保留，itemUnavailable 为 true，再接受返回 409。归档后可再次添加同一印次。
- 登录已接入数据库用户（Google 与邮箱验证码注册）。[本轮集成报告](integration-report.md)覆盖浏览器密码登录，未验证真实 Google 身份提供方。

## Sprint 2 · #192 消息与通知

以下路径均以 `/api` 为前缀，使用现有 JWT Cookie 和 `{"data":...,"message":"ok"}`。仅返回当前账号的数据。完整字段见 [Inbox](issue-192-inbox.md)。

- `GET /dashboard/summary` 保留 openRequests（双方 PENDING 和 ACCEPTED），新增 incomingPendingRequests、outgoingPendingRequests、unreadMessages、unreadTradeEvents。
- `GET /dashboard/activity?tradeIds=<uuid>,<uuid>` 返回上述五项计数、viewerId 和 conversations。可省略 tradeIds，最多 50 个不同 UUID，忽略非参与会话。示例会话 `{"tradeRequestId":"<uuid>","unreadCount":0,"firstUnreadMessageId":null}`。
- `GET /trades/requests/:id/messages` 保留 before 和 limit。includeReadState=true 增加 unread，unreadOnly=true 只查本人收到的未读消息并包含 unread。GET 不更新已读时间。
- `PATCH /trades/requests/:id/messages/read` 提交 `{"messageIds":["<uuid>"]}`，同一交易中对方发送的 1–100 个不同 ID，整批校验，返回 `{"tradeRequestId":"<uuid>","updatedCount":1}`。同步标记对应消息通知。
- `GET /notifications` 支持 unreadOnly、cursor、limit（默认 20，上限 100），返回 viewerId、items、nextCursor、unreadTotal 和 unreadTradeEvents。每项含 id、type、tradeRequestId、messageId、createdAt、readAt、actor.displayName 和 tradeRequest.cardName。游标必须沿用原过滤条件。
- `PATCH /notifications/:id/read` 和 `PATCH /notifications/read-all` 提交 `{}`，分别返回 `{"id":"<uuid>","readAt":"<ISO timestamp>"}` 和 `{"updatedCount":1}`。通知已读不改变正文或交易状态。铃铛只计交易事件，消息角标独立。

上述三个 PATCH 需携带 X-Expected-User-Id（当前用户 UUID），用于检测切换账号。成功 200，参数或头格式错误 400，未登录 401，资源不存在或无权访问 404，账号不匹配 409。重复确认已读不会重复计数。

## Sprint 2 · #178 交易评分和评价

沿用 /api 前缀和 JWT Cookie。所有读取均限本人或本笔交易参与者。写入必须携带 X-Expected-User-Id，值为当前账号 UUID。服务端从交易双方推导被评价人，拒绝额外字段。

- `GET /users/me/reviews?page=1` 返回本人收到的评价，按 createdAt 和 id 倒序，每页 10 条。page 为 1–999999 的整数。average 按全部现存评分计算，页面显示一位小数。空结果示例为 `{"data":{"viewerId":"<uuid>","average":null,"count":0,"items":[],"page":1},"message":"ok"}`。每项包含 id、tradeId、score、comment、createdAt 和 reviewer.displayName。
- `GET /trades/requests/:id/reviews` 仅在双方完成交易后可读，返回 viewerId、contactBlocked、mine 和 received。后两者可为 null，存在时含 id、tradeId、reviewerId、score、comment 和 createdAt。拉黑后历史可读。
- `POST /trades/requests/:id/reviews` 提交 `{"score":5,"comment":"Cards matched the listing."}`，score 为整数 1–5，comment 选填，最长 500 字符，首尾空白去除。201 返回 id、tradeId、score、comment 和 createdAt。每人每笔交易最多一条现存评价，按共享 status=COMPLETED 校验。创建与 REVIEW_RECEIVED 通知在同一事务中完成，铃铛计入一次交易更新，链接打开对应交易。
- `DELETE /reviews/:id` 仅原作者可删除，成功 204 无响应体。评分、文字和对应通知同时删除，允许之后重新评价。拉黑时仍可删除自己的记录。
- 无效参数或缺少预期用户头返回 400，未登录 401，非参与方或非作者访问对应资源 404，单方确认、重复评分、拉黑期间新增或账号不符返回 409。
