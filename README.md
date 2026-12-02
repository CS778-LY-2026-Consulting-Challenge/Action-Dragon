# Action Dragon

<h2>Pull and make edit from branches!</h2>
<h1>Never edit on main/root!</h1>

五人团队的 MTG 收藏与附近交易公共工程。前端包含 12 个路由入口，后端保留团队 JWT / HttpOnly Cookie 演示认证、统一响应、DTO 校验及数据库健康检查，PostgreSQL 保存九张业务表及交易消息。

## Windows PowerShell

使用 .nvmrc 指定的 Node 22，推荐 22.18 或更新的 22.x。根目录、frontend 和 backend 分别使用各自的 package-lock.json。

```powershell
Set-Location "$env:USERPROFILE\Desktop\Action-Dragon"
npm.cmd ci
npm.cmd run setup
notepad backend/.env
npm.cmd run db:validate
npm.cmd run db:generate
npm.cmd run db:status
```

setup 保留已有 backend/.env，首次运行时生成本地 JWT 密钥。数据库连接填写在 backend/.env 的 DATABASE_URL，密码中的特殊字符需 URL 编码。已迁移的本地 action_dragon 只需检查状态。**仅新成员的空白本地开发库或隔离 CI 测试库**需要运行 db:init。示例、脚本和实际密码分开，前端环境变量仅配置公开的 API 路径。

```powershell
# 新专用开发库
npm.cmd run db:init
npm.cmd run db:seed
# 可选：载入约 500 条真实印刷版本（Scryfall），用于测试卡牌搜索
npm.cmd run db:seed:cards
# 现有开发库也可验证 seed 幂等、约束及消息重连读取
npm.cmd run db:test
```

## 启动和检查

```powershell
npm.cmd run dev
# 或在两个 PowerShell 窗口分别启动
npm.cmd run dev:be
npm.cmd run dev:fe
```

浏览器访问 http://localhost:5173。Vite 将 /api 转发到 http://localhost:3000，Nest 通过 SELECT 1 检查数据库。访问 http://localhost:5173/api/health 可看到 data.status、data.database 和 message。Ctrl+C 停止开发进程，数据库记录保留。

```powershell
npm.cmd run lint
npm.cmd run format:check
npm.cmd run typecheck
npm.cmd run build
# 主动格式化时使用
npm.cmd run format
```

## 团队接口与数据

- frontend/src 下的 pages、layouts、components、api、types、hooks、routes 提供公共页面入口和类型化 Cookie 请求。交易详情和聊天入口可使用测试请求 ad000001-0000-4000-8000-000000000060。业务页面标记为待开发。
- backend/src/common、health、modules/auth 延续团队骨架，其他业务在 backend/src/modules 下扩展。PrismaService 位于 backend/src/prisma。演示账号 a@example.com / b@example.com 只用于本地 Cookie 测试；其 ID 与数据库 UUID 独立。
- backend/prisma 下保存原始迁移、schema、seed 及 smoke 测试。Seed 包含虚构区域、公共地点、三个用户、三个印刷版本、收藏与两种 Wishlist、交易和一条消息。临时测试消息会在独立连接读回后清理。pgAdmin 中可在 action_dragon → public → messages 查看保留的聊天记录。
- [数据库 ER 图、字段和约束](docs/database-schema.md) · [接口合同及真实认证待审事项](docs/api-contract.md) · [目录与五人分工](docs/project-structure.md) · [后端使用说明](backend/README.md)。

## 协作

GitHub Actions 在普通分支 push 和 PR 创建、更新、重新打开时运行三次 npm ci、ESLint、Prettier、TypeScript、Prisma 校验和生成、前后端构建与隔离 PostgreSQL 测试。提交遵循 Conventional Commits。向 main 提 PR 前请 Hardian 评审公共迁移和真实身份接入，再由对应负责人开发各模块。
