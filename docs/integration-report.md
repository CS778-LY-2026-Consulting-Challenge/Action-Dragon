# Action Dragon 系统集成报告

## 2026-12-10 · 迁移分支合并回归

共同基准 4b2393c，个人提交 cc0314b，团队提交 2608df9。仅 bruno/README.md 出现文本冲突，保留个人库存验证和团队场所用例。API 合同自动合并后，另行核对状态、权限、库存和 Home 统计。原有报告及性能数据保留为历史证据。

- 独立库 action_dragon_personal_test_0fa2e0909a8c，8 项迁移及校验和通过。跨模块 HTTP 125 次请求检查，含为 Bruno 准备独立决策请求的调用。Bruno 28/28，planned 的 11 份模板未运行。
- 后端单元测试 79/79，前端 Node 测试 4/4。独立数据库的 Auth、Cards、Import、Trades、Items 五个 HTTP 套件共 58/58。前后端类型检查、Lint 和构建均通过。
- [交易完成与 Home 对照](e2e-test-report.md)记录 API 和 Edge 的数据来源。首次合并试跑中，交割耗尽了原本供 Bruno 取消请求使用的可交易数量，后续新建请求正确返回 409。改用 A 已有的独立 PENDING 请求并先检查请求人和状态，未修改业务校验。
- 交易请求和库存由真实 HTTP 及数据库核对。浏览器覆盖密码登录、聊天、轮询、断网恢复、会话隔离、添加持卡、接受、保存地点、两次确认及首页读回。测试中的开发预览单独检查，不作为真实交易证据。

### 复跑方式

从仓库根目录执行 `npm run build --prefix backend`。在同一终端把 BRU_CLI 指向现有 @usebruno/cli/bin/bru.js，并把 PLAYWRIGHT_MODULE 指向现有 playwright 或 playwright-core 包目录。未提供前者会跳过 Bruno，未提供后者会跳过 Edge。准备程序只接受本机 action_dragon 配置，并新建随机名称的隔离数据库。需要本机创建测试库权限，不运行 reset。

```powershell
Push-Location backend
try {
  node test/prepare-personal-db.cjs
  if ($LASTEXITCODE -ne 0) { throw 'Integration regression failed' }
} finally { Pop-Location }
```

以下日期更早的记录仅描述当时版本。

## 2026-12-08 · sprint1 edd5d63 与本地 735e55d

独立库 Trade 15/15、Items 11/11，Bruno 26/26。A/B/C 从登录、库存、意向、匹配走到接受、聊天和 Home；完成接口返回 400。Edge 验证登录、首页、聊天和隔离。源码已同步到工作区，尚未记录 Git 合并。详见 [业务验收](e2e-test-report.md) 与 [性能结果](performance-report.md)。

## 2026-12-07 复验

远端 sprint1 和本地待提交合并均指向 `270e670`，当前 HEAD 为 `d15f479`。开发库的 4 项迁移已应用，原 9 表原字段的 SHA-256 摘要与迁移前一致。Prisma Client 6.19.3 已重新生成。

全新测试库 `action_dragon_personal_test_5e422458462a` 通过邮箱密码登录、三个会话的 Home 统计、A/B 双向发送与轮询、刷新后数据库读回及第三方访问限制。数据库 smoke 在 `action_dragon_personal_test_3f682c205bf9` 通过。前端客户端 3/3、后端单元 36/36、HTTP 套件 16/16、跨模块 HTTP 检查 66/66、Bruno 19/19 均通过。19 个已注册接口和 16 个规划模板的方法与路径已逐项核对。ESLint、Prettier、TypeScript 和前后端生产构建通过。外部 Google 登录及 SMTP 投递仍待验收，本轮浏览器验证使用正式密码登录及开发邮件传输。

## 2026-12-06 认证与聊天联调

本地分支 hxin392 在 d15f479 的基础上合入 sprint1 的 270e670。新增的三个 Items 文件来自团队分支。开发库只应用既有迁移；以下账号、库存及消息写入测试均在专用数据库执行。

| 检查              | 实测结果                                                                                                                                                                                                                                                                                                                         |
| ----------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 数据库账号与 Home | Edge 的三个独立浏览器上下文分别使用正式注册接口、测试邮件中的验证码完成注册，再从登录页输入邮箱和密码。三个不同 UUID 与 /auth/me、Dashboard 响应一致。A/B/C 的收藏数量分别为 0/7/0，未结束交易为 1/1/0，页面数字与 API 一致。B 最近添加的批次 ID 正确。                                                                          |
| 交易聊天          | A 创建请求，测试在独立库布置 ACCEPTED。A/B 浏览器双向发送各一条消息，POST 均为 201，对端在三秒轮询中收到。刷新后读回两条原消息，逐条核对数据库 ID、发送者和内容。直接进入聊天页只访问单笔详情，交易列表读取次数为 0。第三方 C 读取详情、历史及尝试发送均返回 404，数据库消息数未增加。                                           |
| 外部身份与预览    | 密码登录使用真实数据库账号、HttpOnly Cookie 和正式服务。邮件验证码由开发邮件传输层提供；外部 SMTP 和真实 Google OAuth 尚未验收。Jest 的 Google 提供方使用替身。另行验证了带示例标签的开发预览。                                                                                                                                  |
| HTTP 与 Bruno     | 独立库通过 66 次 HTTP 检查，覆盖 Dashboard、消息历史、行锁和库存统计；其中 Items 的固定种子持卡人新建返回 201，追加返回 200，同一批次增加到 4。19 个已注册接口的 Bruno 请求及测试通过；16 个规划模板未执行。                                                                                                                     |
| 自动化与构建      | 前端 Node 客户端 3/3，后端 Jest 单元 36/36，Auth/Cards/Trades HTTP 套件 16/16。前后端 ESLint、TypeScript、生产构建及仓库 Prettier 检查通过。                                                                                                                                                                                     |
| 数据库验证        | 本地 action_dragon 的两项待执行迁移已应用，Prisma Client 6.19.3 已生成。4 个迁移校验值与 SQL 一致，原 9 表记录的原字段摘要在迁移前后一致：23 张卡、3 个用户、2 个收藏夹、2 个批次、2 条 Wishlist、1 条交易、1 条消息、各 1 个区域和地点。新增 email_verifications。另一个空测试库通过重复 seed、约束、并发交易和跨连接消息读回。 |

HTTP 和浏览器测试库为 `action_dragon_personal_test_47c941271534`，独立数据库 smoke 使用 `action_dragon_personal_test_741e61ad1a0c`。开发库的迁移前备份存于本机忽略目录 `data/backups/`。新认证下的真实 Google 登录、非开发邮件投递、跨用户 Items 归属以及用户通过页面接受交易仍待验收。负责人及关闭条件见[已知问题](known-issues.md)。

### 复跑 HTTP、Bruno 和浏览器检查

在桌面仓库根目录打开 PowerShell。下面的路径使用本机已安装的 Bruno CLI 和 Playwright Core，并使用已安装的 Microsoft Edge。脚本从本机 backend/.env 读取连接，创建新的专用库并核对全部迁移校验值。

```powershell
npm.cmd run db:generate
npm.cmd run build
$env:BRU_CLI = (Resolve-Path 'node_modules/.integration-bruno/node_modules/@usebruno/cli/bin/bru.js').Path
$env:PLAYWRIGHT_MODULE = (Resolve-Path 'node_modules/.integration-browser/node_modules/playwright-core').Path
Push-Location backend
try { node test/prepare-personal-db.cjs } finally { Pop-Location }
```

## 历史记录 · 2026-12-04 基准 839dc4d

2026-12-04，桌面 hxin392 从 4a55aa8 快进到 **839dc4da6dd5833b5b442824adceb8ed18774bd6**，与本轮 origin/sprint1 一致。结论是可以进行模块演示与 API 联调，真实多用户验收仍需等待 Google 身份接入和 Items 归属修复。

### 当时的模块兼容性

| 链路                      | 实际检查结果                                                                                                                                                                                                                                                                                      |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Collection → Items → Home | Collection 使用 getItems().items，已适配 {items,nextCursor}。后端排除已归档批次和收藏夹。独立库中给样例 A 增加数量为 4 的批次后，Home 从 21 增到 25，最近记录的批次 ID、数量、卡名与 Items 一致，B 仍为 6。归档后恢复原总数和最近列表。Items 固定读取种子用户，因此结论仅覆盖该持卡人的正向流程。 |
| Trade → Home              | 收件和发件页面传 direction、cursor；Chats 使用相同接口查参与的全部交易。关闭 A/B 的一单，再由 C 向 B 创建 PENDING 请求后，三人的列表活跃数与各自 Home 吻合，分别为 1、2、1。创建请求后批次数量及可交换量维持 3/1。                                                                                |
| Trade → Chat              | C/B 新交易历史为空，待接受状态发送返回 409、数据库仍零条。先前关闭的 A/B 交易可读回双方消息，原 ID、内容及作者保留。关闭交易由专用库事务布置；尚无用户可操作的状态更新 API。                                                                                                                      |
| 页面与传输                | 真实 Edge → Vite → Nest 验证 Home、Collection、Trade 两个方向、Chats 以及 Trade Details → Chat。Health 返回 200，匿名业务请求及 auth/me 返回 401，无未捕获页面错误。Collection 将 401 显示为通用读取失败。客户端测试另外验证 Page 解包、Cookie、signal 和游标编码。                               |

### 当时的实际测试结果

| 检查                   | 结果和范围                                                                                                                                       |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| 代码质量               | 前后端 ESLint、TypeScript、生产 Build；Prisma generate/validate；Prettier 通过。                                                                 |
| 后端 Jest              | 4 套单元测试 31/31；独立库上的 Cards/Trades HTTP 套件 9/9。                                                                                      |
| 真实 HTTP + PostgreSQL | **62 次请求检查通过**，并额外断言行锁、权限、数据库行及聚合。原 48 次基础上新增 14 次，覆盖上述三条跨模块链路。使用临时测试密钥和 UUID fixture。 |
| 前端自动化             | 2/2 个客户端测试通过，使用受控 fetch 验证传输；浏览器匿名检查另行实测。                                                                          |
| Bruno                  | 对照统一合同逐项核对方法和路径：14 个已注册、18 个规划模板，无重复遗漏。CLI verified 14/14 通过，包括注销后的 Items 401。planned 写请求未执行。  |
| 数据库 smoke           | 九表列与约束、重复 seed、交易生命周期、独立连接读回消息通过。                                                                                    |

主测试库为 `action_dragon_personal_test_5829d303ca0a`；数据库 smoke 使用另一个新库 `action_dragon_personal_test_989276cc8be0`。两个库均成功应用仓库三次迁移，保留供复核。开发库只检查迁移状态，第三次 Items 迁移仍待应用；未重置或迁移现有数据库。

正式 Google 登录、真实双账户浏览器聊天、全部用户的 Items 隔离和完整库存结算均未签收。本次未改动业务服务或认证。[API 合同](api-contract.md) · [测试计划](test-plan.md) · [已知问题](known-issues.md) · [演示指南](demo-guide.md)
