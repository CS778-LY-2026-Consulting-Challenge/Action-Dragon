# 已知集成问题

基准 839dc4d。按对真实双用户验收的影响排序。

| 优先级   | 发现及影响                                                                                                                             | 负责人、依赖与关闭条件                                                                                                                                              |
| -------- | -------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 阻塞     | Items 控制器要求登录，但 ItemsService 查询固定种子持卡人。归档过滤已修正，身份归属仍与按会话查库的 Dashboard 不一致。                  | Nora / Hardian。由当前会话取得数据库 UUID，验证 A/B 只能读取各自库存及归档范围。当前正向样例测试不能关闭该项。[服务](../backend/src/modules/items/items.service.ts) |
| 阻塞     | Google 身份尚未绑定正式数据库用户；演示会话返回 user-a/user-b。消息和交易的测试身份仅限独立服务。                                      | Hardian 完成 Google 登录、账户映射、刷新与登出；Haixiang 复验真实 A/B 的 Home、聊天发送与历史。                                                                     |
| 环境阻塞 | 开发库 action_dragon 的第三次迁移 20261203005508_add_printing_confirmed_and_in_deck 待应用，旧库缺两个布尔字段。                       | Nora / Hardian 审核、备份后在获准的开发环境处理。以 migrate status 和实际列为准；健康接口仅验证连接。                                                               |
| 功能依赖 | 交易列表已上线，详情目前只提供导航；GET/PATCH 单笔详情、状态更新、结算与公共地点选择尚未落地。测试中的状态变更来自 fixture 事务。      | Huanyu / Nora 确认角色、状态和库存结算，完成接受/拒绝/完成后再验收 UI → Chat。                                                                                      |
| 合同限制 | Items 所有活跃批次一次返回，nextCursor 固定 null，没有真正的 limit/cursor/collectionId 筛选；Collection 未区分 401 和一般读取错误。    | Nora。按合同协商分页、认证错误呈现，更新调用方和测试。                                                                                                              |
| 兼容风险 | Wishlist 的后端 card 可以为 null，页面类型和部分渲染路径假定它存在。                                                                   | Pony。统一空值类型及降级显示，在缺少代表印刷时验证。                                                                                                                |
| 剩余模块 | Profile、Areas、Venues、Collection CRUD、Items 写入、Import、Nearby Matching 等仍有 planned 路由。列表 UI 的示例数据不能代替这些模块。 | Hardian 负责资料/Areas，Huanyu 负责 Venues，Nora 负责收藏和持卡写入，Pony 负责 Import，Hardian/Nora 负责匹配。按[合同](api-contract.md)逐项交付。                   |

本轮已关闭的测试基础问题：个人测试入口改为核对迁移名称及校验值；本机独立库在 test 环境可运行 Cards/Trades 专用套件；Items 的 Bruno 请求已移到 verified 并验证匿名访问。
