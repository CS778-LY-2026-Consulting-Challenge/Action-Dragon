# Action Dragon 集成演示指南

建议顺序为公开搜索、本人工作区、交易列表与聊天、真实 API 证据。演示时始终说明当前使用匿名访问、开发示例还是真实 PostgreSQL 加测试身份。

## 双账号交易演示

在 `backend/.env` 中设置 `TRADE_DEMO_PASSWORD`（8–128 个字符），从仓库根目录运行 `npm run db:init` 和 `npm run db:seed`。新建的两个本地账号使用这个密码，已有账号沿用原密码。重复运行会保留已有交易及手动操作的结果。

登录 Alex（`requester@example.invalid`）打开 Trades → Outgoing。另用一个浏览器会话登录 Jamie（`owner@example.invalid`），打开 Trades → Incoming。两个列表可从不同视角打开同一批交易。

| 状态   | 卡片            |
| ------ | --------------- |
| 待处理 | Counterspell    |
| 已接受 | Sol Ring        |
| 已拒绝 | Brainstorm      |
| 已取消 | Lightning Helix |
| 已完成 | Path to Exile   |

现场发起请求时，在 Alex 的心愿单中对 Lightning Bolt 点 **Find nearby**。Jamie 的 **Trade demo** 收藏夹另有一张可交换的 Lightning Bolt。五笔预设请求都不占用它。

## 启动和检查

从桌面仓库根目录分别在两个 PowerShell 终端运行 `npm.cmd run dev:be` 和 `npm.cmd run dev:fe`。已有服务可直接使用。打开 `http://127.0.0.1:5173/api/health`，应返回 database 为 connected；开发库迁移是否齐全另用 `npm.cmd --prefix backend run db:status` 检查。遇到待办迁移，选择已准备好的独立测试环境演示受影响的功能。

| 演示步骤          | 操作                                                                                                                     | 预期及讲解边界                                                                                                                          |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------- |
| 1. 公开卡牌       | /search 中输入现有卡名，如开发样本的 Brainstorm，打开详情并切换印刷。                                                    | 从实际目录读取；印刷详情使用 /cards/search 的 oracleId 参数。                                                                           |
| 2. Home           | 未登录打开 /，再显式选择开发预览，或访问 /?preview=1。                                                                   | 匿名访问显示登录入口。预览里的用户名、统计、最近记录为示例；退出预览回到正式入口。                                                      |
| 3. 收藏与交易     | 访问 /collection、/trades，切换 Incoming / Outgoing。在浏览器 Network 中确认 /items 和带 direction 的 /trades/requests。 | 匿名时均为 401；Collection 当前显示通用错误。开发模式可用 Trades 的示例按钮讲解布局。样例 ID 不作为真实交易 ID。                        |
| 4. Chats / Chat   | 从 /chats?preview=1 选择会话，试发一条消息，加载早期历史，再打开非 ACCEPTED 会话。                                       | 标注为示例，发送仅在本标签页内存中生效。可演示只读状态、回车发送和返回列表。真实交易深链为 /trades/:id/chat。                           |
| 5. 真实数据库证据 | 按[测试计划](test-plan.md)运行独立测试入口；指出 A/B/C 汇总、持久化消息、并发状态检查及实际请求计数。                    | 测试生成的是独立服务的临时会话。可展示 [Integration Report](integration-report.md) 中的实际结果，勿展示密钥、真实 Cookie 或数据库 URL。 |

本地交易演练使用上面的 Alex 和 Jamie 账号。部署环境的验收需要在团队测试站另行验证。
