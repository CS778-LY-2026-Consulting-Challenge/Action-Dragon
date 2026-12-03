# HTTP API 合同

根路径为 `/api`。已实现数据库健康检查和队友的演示登录、会话查询及登出。其余业务接口为待开发合同。表中的成功响应描述 data 内容，传输时统一包装为 `{data,message}`。

## 通用规则

- 请求及响应为 JSON，字段用 camelCase，标识为 UUID，时间为 UTC ISO 8601。价格以十进制字符串传输。
- 浏览器请求使用 `credentials: "include"`。服务端从 HttpOnly Cookie `actiondragon.access_token` 验证 JWT。私有路由必须标注 `@Auth()`，身份由 `@CurrentUser()` 取得，`@Public()` 用于公开例外。
- 列表默认 `limit=50`、最大 100，分页返回 `{items,nextCursor}`，末页游标为 null。业务列表使用不透明 cursor；消息历史用 before。DTO 拒绝未知属性和越界数量。
- 读取/更新成功 200，创建 201，删除/归档 204。400 参数错误，401 未认证，404 资源不存在或无权知道其存在，403 已知资源操作无权，409 重复或状态/库存冲突。统一错误体 `{statusCode,message}`，message 可为字符串或校验信息数组。健康检查数据库不可用返回 503。
- 仅自己的资料可包含登录邮箱，所有响应禁止输出 passwordHash。公开用户引用只含 id、displayName 和可选 avatarUrl。

## 接口清单

下表均以 /api 为前缀。按当前实现，health、login、logout 为公开路由，auth/me 使用守卫；候选公共目录/区域/地点查询允许匿名，其余私有业务需要认证。PrismaModule 是内部数据访问服务，无 HTTP 路由。

| 模块 · 负责人                        | 方法及路径                                          | 请求                                                                                | 成功响应与访问范围                                                                                                                                                             |
| ------------------------------------ | --------------------------------------------------- | ----------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Health · 公共 · 已实现               | GET /health                                         | 无                                                                                  | 200 `{"data":{"status":"ok","database":"connected"},"message":"ok"}`；执行 SELECT 1                                                                                            |
| Auth · Hardian · 演示已实现          | POST /auth/login                                    | {email}，仅识别现有内存演示账号                                                     | 200，HttpOnly Cookie 和 data 中的 id、email、displayName                                                                                                                       |
| Auth · 已实现                        | GET /auth/me；POST /auth/logout                     | me 需有效 Cookie                                                                    | 本人演示资料，或登出并清除 Cookie 后返回 {ok:true}                                                                                                                             |
| Users · Hardian                      | GET /me；PATCH /me                                  | PATCH 可选 displayName, avatarUrl, areaId, locationOptIn                            | 自己的 id, displayName, avatarUrl, email, areaId, locationOptIn；启用匹配须已选区域                                                                                            |
| Cards · Pony · 已实现                | GET /cards/search                                   | q?, oracleId?, setCode?, cursor?, limit?；q 与 oracleId 至少传一个                  | 公开目录分页，每项 id, oracleId, name, setCode, collectorNumber, imageUrl, setName, typeLine, manaCost, oracleText, rarity, finishes, releasedAt；多个印刷分别显示，规则见下文 |
| Collections · Nora                   | GET /collections；POST /collections                 | POST name, description?                                                             | 本人活动收藏夹分页或新行，含 id, name, description, createdAt, updatedAt                                                                                                       |
| Collections · Nora                   | PATCH /collections/:id；DELETE /collections/:id     | PATCH name?, description?                                                           | 本人更新的收藏夹；删除执行归档并返回 204，有活跃请求返回 409                                                                                                                   |
| Items · Nora                         | GET /items；GET /items/:id                          | 列表可传 collectionId, cursor, limit                                                | 本人活动批次分页或单项，含 id, collectionId, cardId, finish, language, condition, quantity, tradeQuantity, purchasePrice, currency, createdAt                                  |
| Items · Nora                         | POST /items；PATCH /items/:id；DELETE /items/:id    | 新增 collectionId, cardId, quantity 及可选基础属性；更新数量/属性；删除无请求体     | 本人批次或归档 204；验证所属收藏夹、金额/币种及已承诺库存                                                                                                                      |
| Wishlist · Pony · 已实现，待真实登录 | GET /wishlist；POST /wishlist；DELETE /wishlist/:id | POST 任意版 {oracleId,quantity?} 或指定版 {cardId,quantity?}，quantity 1–99，默认 1 | 本人列表分页或单项 {id,oracleId,cardId,quantity,createdAt,card}；新建 201，重复添加累加并返回 200，移除 204；规则见下文                                                        |
| Import · Pony                        | POST /import/decklist                               | {text}，按行解析数量与卡名                                                          | {addedCount,skipped:[{line,reason}]}；有歧义的行提示用户，成功行写入本人 Wishlist                                                                                              |
| Areas · Hardian                      | GET /areas                                          | city?, cursor?, limit?                                                              | 公共区域分页 {id,name,city}                                                                                                                                                    |
| Venues · Huanyu                      | GET /venues                                         | areaId?, cursor?, limit?                                                            | 启用的公共地点分页 {id,areaId,name,address}                                                                                                                                    |
| Matching · Hardian，界面 Nora        | GET /trades/matches                                 | wishlistItemId?, radiusKm?, cursor?, limit?                                         | 结果分页 {itemId,cardId,owner,areaName,distanceBand,tradeQuantity}；只返回授权且可交换的其他用户                                                                               |
| Trades · Huanyu                      | GET /trades/requests；GET /trades/requests/:id      | 列表可筛 status, cursor, limit                                                      | 参与的请求分页或详情；含 id, requester, owner, itemId, cardName, quantity, status, venue, createdAt, respondedAt, completedAt                                                  |
| Trades · Huanyu                      | POST /trades/requests；PATCH /trades/requests/:id   | POST {itemId}；PATCH {status?,venueId?}                                             | 由登录用户发起对一张卡的请求；更新返回持久化结果；库存、重复活跃请求或状态冲突 409                                                                                             |
| Dashboard · Haixiang                 | GET /dashboard/summary                              | 无                                                                                  | {user,totalCards,recentItems,openRequests}                                                                                                                                     |
| Messages · Haixiang                  | GET /trades/requests/:id/messages                   | before?, limit?                                                                     | 双方私有历史分页 {items,nextCursor}                                                                                                                                            |
| Messages · Haixiang                  | POST /trades/requests/:id/messages                  | 仅 {content}                                                                        | 201，一条数据库生成的消息                                                                                                                                                      |

## 卡牌搜索与心愿单

`GET /api/cards/search` 为公开路由。q 按名称做不区分大小写的部分匹配，去除首尾空格后为 1–100 字符；setCode 为 2–8 位字母或数字，不区分大小写。只传 q 时按 name、setCode、collectorNumber、id 排序。传 oracleId 时只返回这张卡的全部印刷，按 releasedAt 从新到旧排序，日期未知的排在最后，供卡牌详情页列出版本。两个参数都缺少、oracleId 不是 UUID 或游标无效时返回 400。

setName、typeLine、manaCost、oracleText、rarity、releasedAt 来自 Scryfall 导入，缺失时为 null，finishes 缺失时为 []。releasedAt 是日期，传输为 UTC 零点的 ISO 时间。开发种子的 504 张卡只有基础字段，完整字段需导入 Scryfall 数据，例如 `catalog-20.ndjson` 样例。价格字段暂不返回。

心愿单的三个接口都需要登录会话对应数据库用户；演示登录的 user-a / user-b 返回 401，真实登录接入前前端先用模拟数据。POST 不能同时传 oracleId 和 cardId，卡牌不存在返回 404。同一用户对同一张卡的同一版本选择（任意版或同一 cardId）只保留一行：再次添加时数量累加并返回 200，累加后超过 99 返回 409。返回的 card 含 name、imageUrl、setCode、collectorNumber；任意版的 setCode 和 collectorNumber 为 null，图片取该卡的一张代表印刷。删除他人或不存在的条目统一返回 404。

## 交易、位置与首页

`GET /api/trades/requests` 已实现。登录用户可传 `direction=incoming`（本人是持卡人）或 `direction=outgoing`（本人是请求人）；省略时列出本人参与的全部请求。可叠加 `status` 筛选，按 `createdAt`、`id` 倒序排列。默认每页 50 条，`limit` 范围为 1–100。返回 `data.items` 和 `data.nextCursor`；使用相同筛选条件并传入上一页的 `nextCursor` 作为 `cursor` 即可继续，末页游标为 `null`。

`POST /api/trades/requests` 已实现。登录会话须对应数据库用户，请求体只接受 `{itemId}`。成功返回 201，交易初始为 `PENDING`，数量为 1，地点为空。请求自己的批次返回 400；批次不存在、批次或收藏夹已归档返回 404；剩余可交换数量不足或同一请求人对同一批次已有活跃请求返回 409。待响应请求不占用库存，已接受的请求每笔占用一张。演示登录仍待接入真实用户，HTTP 集成测试可在已配置本地数据库的 `backend/` 目录运行 `npm run test:trades`。

候选状态机由 Huanyu 确认。持卡人可将 PENDING 设为 ACCEPTED 或 DECLINED，请求人可取消 PENDING；ACCEPTED 可由有权的参与方完成或取消，终态只读。接受和库存调整在同一事务锁定目标 item，重新检查归档情况和剩余名额。仅双方能选择有效公共地点。完成的库存结算和双方确认规则待定。

区域选择与授权独立。附近匹配使用公开区域中心计算距离段，精确版本比较 cardId，任意版本比较 oracleId。响应不含个人坐标、私人收藏价格或邮箱。

首页 totalCards 是当前用户未归档收藏夹内未归档批次 quantity 的和。recentItems 按 createdAt、id 倒序取最近 5 项，元素含 id、cardName、imageUrl、quantity、createdAt。openRequests 统计自己作为任意一方的 PENDING 和 ACCEPTED 请求。空集返回 0 和 []。

## 聊天验收合同

- GET/POST 均验证当前登录者是交易双方之一。匿名 401，对无关账号和不存在交易统一 404。数据库已有发送者约束，未来 HTTP 接口还要防止代发、越权读取和分页跨交易。
- GET 在指定 tradeRequestId 内按 (createdAt,id) 倒序取最新 limit 条，响应中的 items 按正序显示。before 是上一页最旧元组的不透明游标，查严格更早记录。每条含 id, tradeRequestId, senderId, content, createdAt。
- POST 仅接受普通文本 content，先 Unicode trim，再按 Unicode 码点校验 1–2000。senderId 来自认证上下文，写入成功后返回数据库记录。候选策略为仅 ACCEPTED 可发、终态可读，状态校验须与写入同一事务。
- 页面每 3 秒刷新当前交易的新消息；跟进分页直到追上已见记录，按 id 去重并保留已载入历史。切换交易/账号或卸载时中止请求、清理上一用户状态。发送失败保留输入，发送中防止重复点击。
- 后续 HTTP 验收分别用 A、B、C 登录，检查 A/B 双向发送、C 越权、伪造 senderId、无效正文、终态、分页和刷新恢复。本轮 smoke 已覆盖数据库层的写入、重连、关联和无关发送者拒绝。

## Hardian 待审的真实身份接入

现有 AuthService 只识别内存中的两个演示用户，JWT sub 为 user-a / user-b。业务表的 user_id 和 sender_id 为 UUID。演示身份仅用于验证 Cookie 流程，不可映射成持卡人或聊天发送者。新增业务写接口前须先完成身份接入。

建议在 AuthService 中按经规范化的 email 查询用户、验证 password_hash（或验证团队选定的身份提供方），成功后才签发 sub=users.id 的 JWT。登录响应沿用公开字段；查询个人会话时重新核验有效用户，旧演示 token 应失效。认证来源、凭据迁移和账号绑定由 Hardian 审核。受保护的交易和消息路由还要检查参与关系。前端通过 Cookie 恢复会话，不保存 JWT。
