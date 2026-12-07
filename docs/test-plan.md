# 集成测试计划

适用于桌面项目和 Node 22。以下 PowerShell 命令从仓库根目录执行，每步成功后再运行下一步。

```powershell
Set-Location 'C:\Users\86136\Desktop\Action-Dragon'
npm.cmd run db:generate
npm.cmd run db:validate
npm.cmd run lint
npm.cmd run format:check
npm.cmd run typecheck
npm.cmd run build
npm.cmd --prefix backend test -- --runInBand
Push-Location frontend
node --test personal-client.test.mjs
Pop-Location
Push-Location backend
node test/prepare-personal-db.cjs
Pop-Location
```

准备程序从 backend/.env 取得本机建库连接，每次创建一个新的 action_dragon_personal_test_ 加 12 位十六进制后缀的数据库，核对全部迁移名称和 SQL 校验值，布置 fixture，运行个人/跨模块 HTTP suite 和 Cards/Trades 专用 Jest。每次运行输出库名并保留数据。依赖数据库角色有建库权限。

需要运行 Bruno 时，执行准备程序前设置 BRU_CLI 为本机 Bruno CLI 的 bru.js 绝对路径。本次工具安装在项目忽略目录 `node_modules/.integration-bruno/node_modules/@usebruno/cli/bin/bru.js`。准备程序将 verified 集合指向独立测试服务的实际端口。

单独复验数据库 smoke：另建符合上述命名规则的专用空库，在测试终端将 DATABASE_URL 指向该库，设置 NODE_ENV=test，核对目标后在 backend 运行 `npx --no-install prisma migrate deploy` 和 `npm.cmd run db:test`。smoke 建立自己的 fixture，与主 HTTP 库分开运行。

| 场景               | 布置、动作及通过条件                                                                                                                         |
| ------------------ | -------------------------------------------------------------------------------------------------------------------------------------------- |
| 已有权限与历史测试 | A/B 为交易双方，C 非参与。复用已有未登录、非参与、空账户、伪造字段、等时间分页和并发测试；验证消息仅在已接受状态写入并能重新读取。           |
| 新增库存统计       | 在专用库添加 A 的 4 张持卡批次，比较 Items 与 Dashboard 总量、最近记录和 B 总量，归档后比较原始快照。批次写接口未实现，布置数据使用 Prisma。 |
| 新增交易统计       | 延续已有取消与创建步骤，对 A/B/C 分别比对各自交易列表 PENDING、ACCEPTED 数量与 openRequests；检查创建待接受请求没有扣减库存。                |
| 新增会话生命周期   | 读取新建交易，检查没有其他会话消息；发送被拒后查行数。重新读取旧交易核对成功发送的两条记录。                                                 |
| 前端与合同         | 客户端验证 Items、Trades 的分页对象、方向和游标；Edge 实际检查匿名入口和请求路径。Bruno 按顺序运行；计划接口不计成功。                       |
| 发布前补验         | Google 完成后 A/B 分浏览器登录，各自核对收藏、匹配、发起与接受交易、聊天、刷新、登出和重登。按角色核对所有者和库存，保存脱敏记录。           |

复测记录应包含提交、测试库、请求状态、期望与实际数量。真实 Google 会话和测试 JWT 的证据分别登记；不得保存密钥或 Cookie 值。
