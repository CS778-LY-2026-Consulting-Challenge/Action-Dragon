# 已知集成问题

## 本轮默认收藏夹边界

- 首次添加并发：5 个新账号各同时写 10 个不同批次。各账号均只建了 1 个默认夹，成功数依次为 10、1、1、1、1。共 36 次 HTTP 500；成功数与实际持久化批次数一致。resolveCollectionId 先读再建；(userId,name) 唯一约束防止同名重复，但冲突发生在库存写入重试之前。由 Nora 评估。
- 已归档的同名默认夹：用夹具保留一个已归档 My collection、无活动夹，省略 collectionId 添加时报 500。归档夹名不同时自动创建成功。唯一约束覆盖归档行；独立收藏夹 CRUD 仍不属于本 Sprint。
- 关闭条件：并发首添的所有有效请求都能持久化且仅产生一个活动默认夹；同名归档边界有明确可验证行为。原始证据见 [默认收藏夹测试记录](scale-evidence-0ff2afccb693.json)。

## 2026-12-08 · edd5d63 复验（以下旧基线留作历史）

- 已关闭：Items 真实用户隔离、按会话新增/编辑/归档及 12 项 Trade 回归。分页已有实现；Nora 确认独立收藏夹 CRUD 为 Out of Scope。
- 已验证：正式匹配、请求、接受和参与者聊天。Complete Trade 由 Huanyu 负责；上轮仍阻塞：完成接口不接受 COMPLETED（400），无法验证成交交割和关闭后的首页计数。
- 性能观察：100 并发轮询 P95 403.9 ms，小目录子串查询顺序扫描；没有生产容量结论。详见 [性能报告](performance-report.md)。


基准 sprint1 `270e670`。按对真实双用户验收的影响排序。

| 优先级   | 发现及影响                                                                                                                                   | 负责人、依赖与关闭条件                                                                                                                            |
| -------- | -------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| 阻塞     | GET/POST /items 均使用固定种子用户。其他已登录用户的列表和写入归属与 Dashboard 的会话 UUID 不一致。                                          | Nora 对接会话 UUID 后复验 A/B 各自添加、累加、归档与首页统计。                                                                                    |
| 环境依赖 | Google 验证与数据库账号绑定已实现。本地未配置 Google Web Client ID 或真实 SMTP；邮箱测试账号与 Google 提供方、外部邮件投递分别验收。         | Hardian 协调本地 OAuth / SMTP 配置；Haixiang 用真实 Google 账号复验 Home 和 Chat。                                                                |
| 功能依赖 | 参与者可通过 GET /trades/requests/:id 查看详情；状态更新、库存结算及地点选择尚待交付。独立库中的 ACCEPTED 状态由测试准备。                   | Huanyu / Nora 交付状态和结算规则后复验从发起、接受到聊天的完整流程。                                                                              |
| 合同限制 | Items 所有活跃批次一次返回，nextCursor 固定 null，没有真正的 limit/cursor/collectionId 筛选；Collection 未区分 401 和一般读取错误。          | Nora。按合同协商分页、认证错误呈现，更新调用方和测试。                                                                                            |
| 兼容风险 | Wishlist 的后端 card 可以为 null，页面类型和部分渲染路径假定它存在。                                                                         | Pony。统一空值类型及降级显示，在缺少代表印刷时验证。                                                                                              |
| 剩余模块 | Profile、Areas、Venues、Collection CRUD、Items 编辑及归档、Import、Nearby Matching 等仍有 planned 路由。列表 UI 的示例数据不能代替这些模块。 | Hardian 负责资料/Areas，Huanyu 负责 Venues，Nora 负责收藏和持卡写入，Pony 负责 Import，Hardian/Nora 负责匹配。按[合同](api-contract.md)逐项交付。 |

本轮已关闭的测试基础问题：个人测试入口改为核对迁移名称及校验值；本机独立库在 test 环境可运行 Cards/Trades 专用套件；Items 的 Bruno 请求已移到 verified 并验证匿名访问。
