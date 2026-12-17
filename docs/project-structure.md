# 公共工程结构

```text
.github/workflows/ci.yml        PR 与分支 push 检查，使用独立测试库
backend/
  prisma/
    schema.prisma              公共数据模型
    migrations/                有序 SQL 迁移
    fixtures.ts / seed.ts      事务化开发样本
    smoke.ts                   数据库重连、关系及反例测试
  scripts/                     本地目标校验、迁移历史检查及初始化
  src/
    main.ts / app.module.ts    启动、CORS、DTO 校验和 /api 路由
    common/                    认证装饰器、全局 JWT Guard 与响应拦截器
    health/health.controller.ts       真实数据库健康检查
    prisma/                    PrismaService 和连接生命周期
    modules/
      auth/ users/ areas/        身份、个人资料与区域
      cards/ wishlist/ import/   目录与愿望管理
      collections/ items/        收藏夹及实体卡
      matching/ venues/ trades/  匹配、公共地点与交易
      messages/ dashboard/       交易消息及首页汇总
frontend/
  src/
    main.tsx                   React 入口
    routes/ layouts/           React Router、App Shell 和公共导航
    auth/                      登录状态（AuthProvider）、路由守卫、Google 按钮和账户菜单
    api/ types/ hooks/         类型化 fetch、通信类型和共享 hooks
    components/                页面骨架、读取中/错误/空状态、交易入口
    pages/                     各页面独立目录
docs/                          数据字典、ER 图及接口合同
backend/.env.example           本地数据库、JWT、Google 登录与发信配置模板
frontend/.env.example          前端配置模板；实际值写在 frontend/.env.local
package.json / package-lock.json  根工具链；frontend 与 backend 各有独立锁文件
```

## 模块所有者

| 成员     | 开发区域                                                 |
| -------- | -------------------------------------------------------- |
| Hardian  | Schema、迁移、Prisma、用户资料、区域 seed、匹配 API      |
| Nora     | 收藏夹和持卡批次前后端、区域选择与 Nearby Matching 界面  |
| Pony     | 登录注册、Card Search、Wishlist、Import 与后续部署       |
| Huanyu   | 交易、状态、公共地点选择；接入实际卡牌数据时协调导入映射 |
| Haixiang | 公共前端整合、CI、README、Home 和 Chat                   |

## 前端入口

| 路径               | 页面目录与用途                                         |
| ------------------ | ------------------------------------------------------ |
| `/`                | `frontend/src/pages/home/` · Home                      |
| `/login`           | `frontend/src/pages/login/` · Sign in                  |
| `/signup`          | `frontend/src/pages/signup/` · Create account          |
| `/forgot-password` | `frontend/src/pages/forgot-password/` · Reset password |
| `/profile`         | `frontend/src/pages/profile/` · Profile                |
| `/search`          | `frontend/src/pages/search/` · Card Search             |
| `/collection`      | `frontend/src/pages/collection/` · My Collection       |
| `/wishlist`        | `frontend/src/pages/wishlist/` · Wishlist              |
| `/import`          | `frontend/src/pages/import/` · Import                  |
| `/nearby`          | `frontend/src/pages/nearby/` · Nearby Matching         |
| `/trades`          | `frontend/src/pages/trades/` · Trade Requests          |
| `/trades/:id`      | `frontend/src/pages/trade-details/` · Trade Details    |
| `/chats`           | `frontend/src/pages/chats/` · Chats                    |
| `/trades/:id/chat` | `frontend/src/pages/chat/` · Trade Chat                |

`/profile`、`/collection`、`/import`、`/nearby` 和 `/trades/:id` 需要登录，未登录时跳到 `/login?next=…`，登录后回到原页面；其他页面自己显示未登录状态。页面里用 `useAuth()`（`frontend/src/auth/AuthContext.ts`）读取当前账户。

在 Chats 列表选择交易即可进入会话。聊天页也支持通过交易 ID 直接访问，并提供查看交易详情的入口。公共状态组件显示真实服务状态。新增接口请在对应 Nest 模块注册 Controller、Service 和 DTO，并在 frontend/src/api 中添加有类型的请求方法。跨模块先协调响应结构和授权策略，公共模型改动交由 Hardian 评审。

### Home 与聊天页面使用

在仓库根目录分别运行 `npm run dev:be` 和 `npm run dev:fe`，打开 `http://127.0.0.1:5173`。已有服务时直接访问。

- Home 通过 `GET /api/dashboard/summary` 显示当前用户、收藏总量、未结束交易数和最近五条收藏。未登录时显示登录入口。
- Chats 通过 `GET /api/auth/me` 确认账户，使用 `GET /api/trades/requests` 分页显示交易对方、卡名、状态与创建时间。直接打开聊天链接时也从交易列表查找对应交易。
- Chat 通过 `GET /api/trades/requests/:id/messages` 每三秒轮询并补齐新消息。点击 **Load earlier messages** 加载更早记录。仅 `ACCEPTED` 交易可以发送；Enter 发送，Shift+Enter 换行。
- 本地开发可访问 `/?preview=1`、`/chats?preview=1` 或 `/trades/sample-trade-1/chat?preview=1` 查看标有 **Developer preview · Sample data** 的示例。模拟发送只保存在当前标签页内存中，刷新即清除。

### 前端验收记录

| 验证环境                 | 已验证内容                                                                                                                                     |
| ------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| 本地真实服务             | 健康接口连接 PostgreSQL；匿名读取 Dashboard、交易列表和聊天记录返回 401。                                                                      |
| 开发预览与浏览器测试响应 | 1440px 和 390px 布局、空状态和重试、交易列表与历史分页、中文输入法、双向气泡、发送防重、失败保留草稿、状态变更后只读、轮询跨页补齐与账户切换。 |
| 生产构建                 | 开发示例及预览入口已排除；匿名访问带预览参数的页面仍显示登录入口。                                                                             |
| 待联调                   | Google 登录，以及两个真实数据库账户互发消息并在刷新后读取对方消息。                                                                            |

后端的 auth、users、cards、collections、items、wishlist、import、areas、venues、matching、trades、messages、dashboard 均在 backend/src/modules/ 中。backend/src/prisma/ 提供全局 PrismaService。根目录沿用团队 .nvmrc、Husky、lint-staged、Commitlint 和 Prettier。
