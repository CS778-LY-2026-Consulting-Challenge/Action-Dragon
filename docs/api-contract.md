# HTTP API 合同

根路径为 `/api`。集成基准为 `839dc4da6dd5833b5b442824adceb8ed18774bd6`。合同列出 32 项，14 项已有控制器（含 3 项演示认证），18 项尚未注册。表中的成功响应描述 data 内容，传输时统一包装为 `{data,message}`。

## 通用规则

- 请求及响应为 JSON，字段用 camelCase，标识为 UUID，时间为 UTC ISO 8601。价格以十进制字符串传输。
- 浏览器请求使用 `credentials: "include"`。服务端从 HttpOnly Cookie `actiondragon.access_token` 验证 JWT。私有路由必须标注 `@Auth()`，身份由 `@CurrentUser()` 取得，`@Public()` 用于公开例外。
- 支持游标的列表默认 `limit=50`、最大 100，分页返回 `{items,nextCursor}`，末页游标为 null。业务列表使用不透明 cursor；消息历史用 before。DTO 拒绝未知属性和越界数量。
- 读取/更新成功 200，创建 201，删除/归档 204。400 参数错误，401 未认证，404 资源不存在或无权知道其存在，403 已知资源操作无权，409 重复或状态/库存冲突。统一错误体 `{statusCode,message}`，message 可为字符串或校验信息数组。健康检查数据库不可用返回 503。
- 仅自己的资料可包含登录邮箱，所有响应禁止输出 passwordHash。公开用户引用只含 id、displayName 和可选 avatarUrl。

## 接口清单

以下路径以 `/api` 为前缀。已实现和演示表示对应 Controller 已注册；Planned/Pending 路由尚未注册。¹ 需要数据库用户 UUID。示例及测试覆盖见[集成报告](integration-report.md)。

| 负责人         | 方法及路径                           | 权限                       | 实际状态               | 请求                                                                                              | 成功响应 data                                                 |
| -------------- | ------------------------------------ | -------------------------- | ---------------------- | ------------------------------------------------------------------------------------------------- | ------------------------------------------------------------- |
| 公共           | `GET /health`                        | 公开                       | 已实现                 | 无                                                                                                | 200 {status:"ok",database:"connected"}，连库 SELECT 1         |
| Hardian        | `POST /auth/login`                   | 公开                       | 演示                   | {email}                                                                                           | 200 Session，写 HttpOnly Cookie                               |
| Hardian        | `GET /auth/me`                       | 会话                       | 演示                   | 无                                                                                                | 200 Session                                                   |
| Hardian        | `POST /auth/logout`                  | 公开                       | 演示                   | 无                                                                                                | 200 {ok:true}，清 Cookie                                      |
| Hardian        | `GET /me`                            | 本人                       | Planned                | 无                                                                                                | 200 Profile                                                   |
| Hardian        | `PATCH /me`                          | 本人                       | Planned                | displayName?, avatarUrl?, areaId?, locationOptIn?                                                 | 200 Profile；启用定位须已选择区域                             |
| Pony           | `GET /cards/search`                  | 公开                       | 已实现                 | q?, oracleId?, setCode?, cursor?, limit?；前两项至少一项                                          | 200 Page<CardPrinting>，卡名与版本分组查询共用                |
| Nora           | `GET /collections`                   | 本人                       | Planned                | cursor?, limit?                                                                                   | 200 Page<Collection>，活动收藏夹                              |
| Nora           | `POST /collections`                  | 本人                       | Planned                | name, description?                                                                                | 201 Collection                                                |
| Nora           | `GET /collections/:id`               | 本人                       | Planned · V2 草案      | 本地收藏夹 ID                                                                                     | 200 Collection                                                |
| Nora           | `PATCH /collections/:id`             | 本人                       | Planned                | name?, description?                                                                               | 200 Collection                                                |
| Nora           | `DELETE /collections/:id`            | 本人                       | Planned                | 无                                                                                                | 204 归档；活跃请求冲突规则 Pending                            |
| Nora           | `GET /items`                         | 已登录；当前固定样例持卡人 | 已实现，用户隔离待修复 | 无已实现查询参数                                                                                  | 200 {items: ItemWithCard[], nextCursor: null}                 |
| Nora           | `GET /items/:id`                     | 本人                       | Planned                | 批次 ID                                                                                           | 200 Item                                                      |
| Nora           | `POST /items`                        | 本人                       | Planned                | collectionId?, cardId, quantity；可选工艺、语言、品相、交换数量、印次已确认、组牌中、购入价与币种 | 201 Item                                                      |
| Nora           | `PATCH /items/:id`                   | 本人                       | Planned                | 可变属性、数量、交换数量、印次已确认、组牌中或购入价与币种                                        | 200 Item；库存承诺的处置 Pending                              |
| Nora           | `DELETE /items/:id`                  | 本人                       | Planned                | 无                                                                                                | 204 归档                                                      |
| Pony           | `GET /wishlist`                      | 本人                       | 已实现¹                | cursor?, limit?                                                                                   | 200 Page<WishlistItem>                                        |
| Pony           | `POST /wishlist`                     | 本人                       | 已实现¹                | oracleId 或 cardId 二选一，quantity?                                                              | 201 新建或 200 累加；WishlistItem                             |
| Pony           | `DELETE /wishlist/:id`               | 本人                       | 已实现¹                | 条目 ID                                                                                           | 204                                                           |
| Pony           | `POST /import/decklist/preview`      | 本人                       | Planned · V2 草案      | {text}                                                                                            | 200 {lines}，解析结果及原因，预览只读                         |
| Pony           | `POST /import/decklist`              | 本人                       | Planned                | {text}                                                                                            | 200 {addedCount,skipped:[{line,reason}]}，目标为本人 Wishlist |
| Hardian        | `GET /areas`                         | 公开                       | Planned                | city?, cursor?, limit?                                                                            | 200 Page<Area>                                                |
| Huanyu         | `GET /venues`                        | 公开                       | Planned                | areaId?, cursor?, limit?                                                                          | 200 Page<Venue>，仅启用地点                                   |
| Hardian / Nora | `GET /trades/matches`                | 本人                       | Planned                | wishlistItemId?, radiusKm?, cursor?, limit?                                                       | 200 Page<Match>，区域授权和可交换库存                         |
| Huanyu         | `GET /trades/requests`               | 交易双方                   | 已实现¹                | direction? (incoming/outgoing), status?, cursor?, limit?                                          | 200 Page<Trade>                                               |
| Huanyu         | `POST /trades/requests`              | 本人                       | 已实现¹                | {itemId}                                                                                          | 201 Trade，状态 PENDING、quantity=1、venue=null               |
| Huanyu         | `GET /trades/requests/:id`           | 交易双方                   | Planned                | 交易 ID                                                                                           | 200 Trade                                                     |
| Huanyu         | `PATCH /trades/requests/:id`         | 交易双方                   | Pending                | status?, venueId?                                                                                 | 200 Trade；状态机、库存结算与操作角色待确认                   |
| Haixiang       | `GET /dashboard/summary`             | 本人                       | 已实现¹                | 无                                                                                                | 200 Dashboard，按本人两种参与角色统计活跃交易                 |
| Haixiang       | `GET /trades/requests/:id/messages`  | 交易双方                   | 已实现¹                | before?, limit?                                                                                   | 200 Page<Message>，页内正序                                   |
| Haixiang       | `POST /trades/requests/:id/messages` | 交易双方                   | 已实现¹                | 仅 {content}                                                                                      | 201 Message；仅 ACCEPTED 可发送为候选规则                     |

## 卡牌搜索与心愿单

`GET /api/cards/search` 为公开路由。q 按名称做不区分大小写的部分匹配，去除首尾空格后为 1–100 字符；setCode 为 2–8 位字母或数字，不区分大小写。只传 q 时按 name、setCode、collectorNumber、id 排序。传 oracleId 时只返回这张卡的全部印刷，按 releasedAt 从新到旧排序，日期未知的排在最后，供卡牌详情页列出版本。两个参数都缺少、oracleId 不是 UUID 或游标无效时返回 400。

setName、typeLine、manaCost、oracleText、rarity、releasedAt 来自 Scryfall 导入，缺失时为 null，finishes 缺失时为 []。releasedAt 是日期，传输为 UTC 零点的 ISO 时间。开发种子的 504 张卡只有基础字段，完整字段需导入 Scryfall 数据，例如 `catalog-20.ndjson` 样例。价格字段暂不返回。

心愿单的三个接口都需要登录会话对应数据库用户；演示登录的 user-a / user-b 返回 401，演示会话无法用于数据库业务验收。POST 不能同时传 oracleId 和 cardId，卡牌不存在返回 404。同一用户对同一张卡的同一版本选择（任意版或同一 cardId）只保留一行：再次添加时数量累加并返回 200，累加后超过 99 返回 409。返回的 card 含 name、imageUrl、setCode、collectorNumber；任意版的 setCode 和 collectorNumber 为 null，图片取该卡的一张代表印刷。删除他人或不存在的条目统一返回 404。

## 收藏列表

`GET /api/items` 返回未归档收藏夹中的未归档批次，按 createdAt 倒序，含关联 card 以及 printingConfirmed、inDeck。Collection 使用 getItems() 解包 data 后读取 items。当前一次返回全部，nextCursor 固定为 null；collectionId、cursor 和 limit 尚未实现。控制器要求会话，但查询使用固定种子用户，**真实用户隔离尚未实现**。Dashboard 则使用实际会话 UUID，独立统计本人未归档库存；两个页面只在持卡人确实相同时可直接比对。收藏夹 CRUD 和批次写接口仍为规划项。

## 交易、位置与首页

`GET /api/trades/requests` 已实现。登录用户可传 `direction=incoming`（本人是持卡人）或 `direction=outgoing`（本人是请求人）；省略时列出本人参与的全部请求。可叠加 `status` 筛选，按 `createdAt`、`id` 倒序排列。默认每页 50 条，`limit` 范围为 1–100。返回 `data.items` 和 `data.nextCursor`；使用相同筛选条件并传入上一页的 `nextCursor` 作为 `cursor` 即可继续，末页游标为 `null`。

`POST /api/trades/requests` 已实现。登录会话须对应数据库用户，请求体只接受 `{itemId}`。成功返回 201，交易初始为 `PENDING`，数量为 1，地点为空。请求自己的批次返回 400；批次不存在、批次或收藏夹已归档返回 404；剩余可交换数量不足或同一请求人对同一批次已有活跃请求返回 409。待响应请求不占用库存，已接受的请求每笔占用一张。演示登录仍待接入真实用户，HTTP 集成测试可在已配置本地数据库的 `backend/` 目录运行 `npm run test:trades`。

候选状态机由 Huanyu 确认。持卡人可将 PENDING 设为 ACCEPTED 或 DECLINED，请求人可取消 PENDING；ACCEPTED 可由有权的参与方完成或取消，终态只读。接受和库存调整在同一事务锁定目标 item，重新检查归档情况和剩余名额。仅双方能选择有效公共地点。完成的库存结算和双方确认规则待定。

区域选择与授权独立。附近匹配使用公开区域中心计算距离段，精确版本比较 cardId，任意版本比较 oracleId。响应不含个人坐标、私人收藏价格或邮箱。

首页 totalCards 是当前用户未归档收藏夹内未归档批次 quantity 的和。recentItems 按 createdAt、id 倒序取最近 5 项，元素含 id、cardName、imageUrl、quantity、createdAt。openRequests 统计自己作为任意一方的 PENDING 和 ACCEPTED 请求。空集返回 0 和 []。

## 聊天验收合同

- GET/POST 均验证当前登录者是交易双方之一。匿名 401，对无关账号和不存在交易统一 404。HTTP 层限定交易参与者、拒绝代传 senderId，分页锚点限定在当前交易。
- GET 在指定 tradeRequestId 内按 (createdAt,id) 倒序取最新 limit 条，响应中的 items 按正序显示。before 是上一页最旧元组的不透明游标，查严格更早记录。每条含 id, tradeRequestId, senderId, content, createdAt。
- POST 仅接受普通文本 content，先 Unicode trim，再按 Unicode 码点校验 1–2000。senderId 来自认证上下文，写入成功后返回数据库记录。候选策略为仅 ACCEPTED 可发、终态可读，发送事务使用 READ COMMITTED 和 FOR SHARE 锁定参与者可见的交易行，读取状态后写入 messages，直到提交才释放锁；非 ACCEPTED 返回 409。Pending Confirmation：Huanyu 与团队确认允许发送的交易状态。
- 页面每 3 秒刷新当前交易的新消息；跟进分页直到追上已见记录，按 id 去重并保留已载入历史。切换交易/账号或卸载时中止请求、清理上一用户状态。发送失败保留输入，发送中防止重复点击。
- A/B/C 测试身份已用于真实 HTTP 测试，包括发送、越权、分页、伪造 senderId、正文校验、终态与并发取消。前端轮询及正式 Google 登录属于独立验收范围。

## Hardian 待审的真实身份接入

现有 AuthService 只识别内存中的两个演示用户，JWT sub 为 user-a / user-b。业务表的 user_id 和 sender_id 为 UUID。演示身份仅用于验证 Cookie 流程，不可映射成持卡人或聊天发送者。正式登录方向为 Google Sign-In，Hardian 负责身份验证、账户绑定及必要的用户数据库调整。仅在独立测试服务使用临时签名密钥和 fixture 身份验证私有业务逻辑。正式 Google 登录端到端尚未验证。

## 字段类型与数据映射

标识为 UUID 字符串（演示 Session.id 例外），时间为 ISO 字符串，计数和数量为整数，Page 的 nextCursor 为 string 或 null。未实现条目的下列形状是前端对接草案。未确认的归档、库存及导入冲突处置为 Pending Confirmation。

| 视图                        | 字段与来源                                                                                                                                                                                                                                                                             |
| --------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Session / Profile           | Session 包含 id、email、displayName（string）。Profile 规划另含 avatarUrl、areaId（可空）、locationOptIn（boolean）。公开用户仅 id、displayName、avatarUrl。                                                                                                                           |
| CardPrinting / WishlistItem | 卡牌 13 个字段见[团队公共类型](../frontend/src/types/api.ts)，映射 card_catalog 的同名 snake_case 列。WishlistItem 含 id、oracleId、cardId（可空）、quantity、createdAt 和目录展示 card；数据库缺少代表印刷时 Service 允许 card 为 null。                                              |
| Collection / Item           | Collection 含 id、name、description（可空）、createdAt、updatedAt。Item 含 id、collectionId、cardId、quantity、tradeQuantity、printingConfirmed、inDeck、finish、condition、language（可空）、purchasePrice、currency（成对可空）、createdAt。均映射对应业务表；购入价为十进制字符串。 |
| Area / Venue / Match        | Area 含 id、name、city。Venue 含 id、areaId、name、address。Match 规划含 itemId、cardId、公开 owner、areaName、distanceBand、tradeQuantity，不回传个人坐标。                                                                                                                           |
| Import                      | addedCount 为整数，skipped 元素含行号 line 与 reason。预览草案的 lines 含 line、name、quantity、匹配的 ID 或跳过原因。                                                                                                                                                                 |
| Trade                       | id、requester、owner、itemId、cardName、quantity、status、venue、createdAt、respondedAt、completedAt。双方为公开用户；venue 为 {id,name} 或 null，两项事件时间可空。cardName 来自 item.card.name。                                                                                     |
| Dashboard / Message         | [个人公共类型](../frontend/src/types/personal.ts)列出每个字段。首页聚合在同一快照内完成。消息的 id、tradeRequestId、senderId、content、createdAt 分别映射 messages 的五列；后端生成 id 与时间。                                                                                        |

## Integration Issues

- Trades 页面已消费 direction=incoming/outgoing 和 cursor；Chats 使用同一路径读取双方参与的交易，再按交易读取消息。交易详情读取和状态变更路由仍待实现。Home 在双方参与的 PENDING、ACCEPTED 请求上计数。

- Pony 的卡牌详情与印刷列表均已通过 search 的 oracleId 模式工作。旧草案中的独立 GET /cards/:id、GET /cards/:id/printings 已被此方案替代，不计入服务端路由。卡牌日期采用当前 UTC 零点 ISO 格式，未承诺价格字段。
- Wishlist Service 允许空的 card，现有前端 WishlistItem 将 card 声明为必填对象。Pony 需统一空值处理。
- Trade 列表当前没有 latestMessage 或 latestMessageAt。聊天历史可单独读取，聊天列表摘要由 Huanyu 对接。状态修改、完成结算和聊天发送权限仍为 Pending Confirmation。
- `POST /items` 的 collectionId 暂为可选，Service 回落到本人活动收藏夹。`GET /collections` 尚未实现，前端目前无从取得该 ID；collections 一组接口排在 items 之后。
- Google 身份尚未绑定数据库 UUID。Hardian 完成接入后需要重新验证浏览器登录、用户切换、私有接口和登出。
