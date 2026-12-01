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
    api/ types/ hooks/         类型化 fetch、通信类型和共享 hooks
    components/                页面骨架、读取中/错误/空状态、交易入口
    pages/                     各页面独立目录
docs/                          数据字典、ER 图及接口合同
backend/.env.example           本地数据库与 JWT 配置模板
package.json / package-lock.json  根工具链；frontend 与 backend 各有独立锁文件
```

## 模块所有者

| 成员     | 开发区域                                                  |
| -------- | --------------------------------------------------------- |
| Hardian  | Schema、迁移、Prisma、登录与用户资料、区域 seed、匹配 API |
| Nora     | 收藏夹和持卡批次前后端、区域选择与 Nearby Matching 界面   |
| Pony     | Card Search、Wishlist、Import 与后续部署                  |
| Huanyu   | 交易、状态、公共地点选择；接入实际卡牌数据时协调导入映射  |
| Haixiang | 公共前端整合、CI、README、后续 Home 和 Chat               |

## 前端入口

| 路径               | 页面目录与用途                                      |
| ------------------ | --------------------------------------------------- |
| `/`                | `frontend/src/pages/home/` · Home                   |
| `/login`           | `frontend/src/pages/login/` · Login                 |
| `/profile`         | `frontend/src/pages/profile/` · Profile             |
| `/search`          | `frontend/src/pages/search/` · Card Search          |
| `/collection`      | `frontend/src/pages/collection/` · My Collection    |
| `/wishlist`        | `frontend/src/pages/wishlist/` · Wishlist           |
| `/import`          | `frontend/src/pages/import/` · Import               |
| `/nearby`          | `frontend/src/pages/nearby/` · Nearby Matching      |
| `/trades`          | `frontend/src/pages/trades/` · Trade Requests       |
| `/trades/:id`      | `frontend/src/pages/trade-details/` · Trade Details |
| `/chats`           | `frontend/src/pages/chats/` · Chats                 |
| `/trades/:id/chat` | `frontend/src/pages/chat/` · Trade Chat             |

每个页面有独立组件。动态页面可从 Trade Requests / Chats 输入交易 UUID 打开，详情与聊天可互跳。公共状态组件显示真实服务状态。新增接口请在对应 Nest 模块注册 Controller、Service 和 DTO，并在 frontend/src/api 中添加有类型的请求方法。跨模块先协调响应结构和授权策略，公共模型改动交由 Hardian 评审。

后端的 auth、users、cards、collections、items、wishlist、import、areas、venues、matching、trades、messages、dashboard 均在 backend/src/modules/ 中。backend/src/prisma/ 提供全局 PrismaService。根目录沿用团队 .nvmrc、Husky、lint-staged、Commitlint 和 Prettier。
