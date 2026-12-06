# 已知集成问题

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
