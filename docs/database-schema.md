# 数据库设计 · Action Dragon

V1 迁移 `20261201000100_team_foundation` 在 PostgreSQL 17 中创建九张业务表。V2 迁移 `20261202000200_expand_card_catalog` 将 card_catalog 扩展为 24 列，九张业务表共 88 列。迁移 `20261204000100_sign_in_accounts` 为登录在 users 增加 google_sub、email_verified_at，password_hash 改为可空，并新增 email_verifications 表。迁移 `20261216000100_password_reset_and_age_check` 为找回密码在 email_verifications 增加 purpose，并在 users 增加 age_confirmed_at。Hardian 负责评审公共 Prisma 模型与迁移。SQL 迁移同时管理 Prisma 模型无法描述的检查、部分唯一索引和触发器。

## 实体关系

```mermaid
erDiagram
  areas |o--o{ users : "chosen area"
  areas ||--o{ venues : contains
  users ||--o{ collections : owns
  collections ||--o{ items : holds
  card_catalog ||--o{ items : printing
  users ||--o{ wishlist_items : wants
  card_catalog |o--o{ wishlist_items : "specific printing and oracle"
  users ||--o{ trade_requests : requests
  users ||--o{ trade_requests : supplies
  items ||--o{ trade_requests : requested
  venues |o--o{ trade_requests : meeting
  trade_requests ||--o{ messages : thread
  users ||--o{ messages : sends
```

## 字段字典

数据库字段采用 snake_case，Prisma 与对外 JSON 使用 camelCase。时间戳包含时区，客户端交换 ISO 8601 UTC 时间。全部外键更新和删除策略为 RESTRICT，以保留交易历史。下表中的空默认值表示需由调用方提供或可空。每个主键均由数据库生成。

### areas

公开区域中心，用于计算约略距离。

| 字段      | PostgreSQL 类型  | 可空 | 默认值            | 约束及用途   |
| --------- | ---------------- | ---- | ----------------- | ------------ |
| id        | uuid             | 否   | gen_random_uuid() | PK。区域标识 |
| name      | varchar(100)     | 否   | —                 | 区域名称     |
| city      | varchar(100)     | 否   | —                 | 城市         |
| latitude  | double precision | 否   | —                 | 区域中心纬度 |
| longitude | double precision | 否   | —                 | 区域中心经度 |

### users

登录身份、个人资料与区域共享授权。

| 字段              | PostgreSQL 类型 | 可空 | 默认值             | 约束及用途                                         |
| ----------------- | --------------- | ---- | ------------------ | -------------------------------------------------- |
| id                | uuid            | 否   | gen_random_uuid()  | PK。用户标识                                       |
| display_name      | varchar(80)     | 否   | —                  | 显示昵称                                           |
| email             | varchar(254)    | 否   | —                  | UNIQUE。规范化登录邮箱                             |
| password_hash     | text            | 是   | NULL               | scrypt 密码哈希；仅 Google 登录的账号为空          |
| avatar_url        | text            | 是   | NULL               | 可选头像                                           |
| area_id           | uuid            | 是   | NULL               | FK → areas.id。主动选择的区域                      |
| location_opt_in   | boolean         | 否   | false              | 是否同意附近匹配                                   |
| created_at        | timestamptz(3)  | 否   | now()              | 建档时间                                           |
| updated_at        | timestamptz(3)  | 否   | now() + 更新触发器 | 最近修改时间                                       |
| google_sub        | varchar(255)    | 是   | NULL               | UNIQUE。Google 账号标识（ID token 的 sub）         |
| email_verified_at | timestamptz(3)  | 是   | NULL               | 邮箱验证码或 Google 确认邮箱的时间                 |
| age_confirmed_at  | timestamptz(3)  | 是   | NULL               | 注册时确认年满 18 岁的时间；增加此检查前的账号为空 |

### email_verifications

非 Gmail 邮箱注册或找回密码时发送的一次性验证码。只保存验证码的 HMAC 哈希。两种用途互不影响：只能用于各自的接口，次数限制和作废也分开计算。

| 字段        | PostgreSQL 类型  | 可空 | 默认值            | 约束及用途                               |
| ----------- | ---------------- | ---- | ----------------- | ---------------------------------------- |
| id          | uuid             | 否   | gen_random_uuid() | PK                                       |
| email       | varchar(254)     | 否   | —                 | 规范化邮箱；与 created_at 组成索引       |
| code_hash   | varchar(128)     | 否   | —                 | HMAC-SHA256(邮箱:验证码)                 |
| attempts    | integer          | 否   | 0                 | 输错次数，满 5 次作废                    |
| expires_at  | timestamptz(3)   | 否   | —                 | 发送后 10 分钟过期                       |
| consumed_at | timestamptz(3)   | 是   | NULL              | 已使用、被新验证码取代或作废的时间       |
| purpose     | EmailCodePurpose | 否   | SIGN_UP           | 用途：SIGN_UP 或 PASSWORD_RESET          |
| created_at  | timestamptz(3)   | 否   | now()             | 发送时间，用于 60 秒重发间隔和每小时上限 |

### venues

供交易双方选择的公共见面地点。

| 字段       | PostgreSQL 类型 | 可空 | 默认值             | 约束及用途              |
| ---------- | --------------- | ---- | ------------------ | ----------------------- |
| id         | uuid            | 否   | gen_random_uuid()  | PK。地点标识            |
| area_id    | uuid            | 否   | —                  | FK → areas.id。所属区域 |
| name       | varchar(150)    | 否   | —                  | 公共地点名              |
| address    | text            | 否   | —                  | 公共地址                |
| is_active  | boolean         | 否   | true               | 是否可选择              |
| created_at | timestamptz(3)  | 否   | now()              | 建档时间                |
| updated_at | timestamptz(3)  | 否   | now() + 更新触发器 | 最近修改时间            |

### card_catalog

每行一个印刷版本，同一张卡可有多个版本。V2 保留 V1 的七个字段与引用关系，新增十七个字段。原有记录的新增字段中，finishes 默认为空数组，其余十六列均为 NULL。

| 字段             | PostgreSQL 类型 | 可空 | 默认值            | 约束及用途                             |
| ---------------- | --------------- | ---- | ----------------- | -------------------------------------- |
| id               | uuid            | 否   | gen_random_uuid() | PK。本地版本标识                       |
| scryfall_id      | uuid            | 是   | NULL              | UNIQUE。官方印刷版本标识；合成样本留空 |
| oracle_id        | uuid            | 否   | —                 | 跨版本分组标识                         |
| name             | text            | 否   | —                 | 卡名                                   |
| set_code         | text            | 否   | —                 | 系列代码                               |
| collector_number | text            | 否   | —                 | 可含字母的收藏编号                     |
| image_url        | text            | 是   | NULL              | 可选图片地址                           |
| lang             | text            | 是   | NULL              | 印刷语言代码                           |
| set_name         | text            | 是   | NULL              | 系列全名                               |
| rarity           | text            | 是   | NULL              | 稀有度                                 |
| released_at      | date            | 是   | NULL              | 发行日期                               |
| image_uris       | jsonb           | 是   | NULL              | 整张卡的各尺寸图片地址                 |
| artist           | text            | 是   | NULL              | 整张卡的画师                           |
| finishes         | text[]          | 否   | 空数组 {}         | 印刷版本可用的表面工艺；未知时为空数组 |
| layout           | text            | 是   | NULL              | 版面类型                               |
| mana_cost        | text            | 是   | NULL              | 整张卡的法术力费用                     |
| type_line        | text            | 是   | NULL              | 类型行                                 |
| oracle_text      | text            | 是   | NULL              | 规则原文                               |
| prices           | jsonb           | 是   | NULL              | 原始价格对象                           |
| price_usd        | decimal(10,2)   | 是   | NULL              | 美元普通版报价                         |
| price_usd_foil   | decimal(10,2)   | 是   | NULL              | 美元闪版报价                           |
| price_updated_at | timestamptz(3)  | 是   | NULL              | 本系统取得价格快照的时间               |
| digital          | boolean         | 是   | NULL              | 是否仅有数字版；NULL 表示未知          |
| card_faces       | jsonb           | 是   | NULL              | 按顺序保存的各牌面数据                 |

### collections

用户收藏夹，归档后排除统计及匹配。

| 字段        | PostgreSQL 类型 | 可空 | 默认值             | 约束及用途            |
| ----------- | --------------- | ---- | ------------------ | --------------------- |
| id          | uuid            | 否   | gen_random_uuid()  | PK。收藏夹标识        |
| user_id     | uuid            | 否   | —                  | FK → users.id。所有人 |
| name        | varchar(100)    | 否   | —                  | 收藏夹名称            |
| description | text            | 是   | NULL               | 说明                  |
| created_at  | timestamptz(3)  | 否   | now()              | 建档时间              |
| updated_at  | timestamptz(3)  | 否   | now() + 更新触发器 | 最近修改时间          |
| archived_at | timestamptz(3)  | 是   | NULL               | 归档时间              |

### items

同一收藏夹内具有一致版本、语言、处理工艺及品相的实体卡批次。

| 字段           | PostgreSQL 类型 | 可空 | 默认值             | 约束及用途                         |
| -------------- | --------------- | ---- | ------------------ | ---------------------------------- |
| id             | uuid            | 否   | gen_random_uuid()  | PK。批次标识                       |
| collection_id  | uuid            | 否   | —                  | FK → collections.id。所在收藏夹    |
| card_id        | uuid            | 否   | —                  | FK → card_catalog.id。所持印刷版本 |
| finish         | Finish          | 否   | UNKNOWN            | 表面工艺                           |
| language       | varchar(16)     | 是   | NULL               | 所持卡牌语言                       |
| condition      | Condition       | 否   | UNKNOWN            | 品相                               |
| quantity       | integer         | 否   | —                  | 持有张数                           |
| trade_quantity | integer         | 否   | 0                  | 可交换张数                         |
| purchase_price | decimal(12,2)   | 是   | NULL               | 每张购入金额                       |
| currency       | char(3)         | 是   | NULL               | 大写三字母币种                     |
| created_at     | timestamptz(3)  | 否   | now()              | 建档时间                           |
| updated_at     | timestamptz(3)  | 否   | now() + 更新触发器 | 最近修改时间                       |
| archived_at    | timestamptz(3)  | 是   | NULL               | 归档时间                           |

### wishlist_items

按统一卡牌标识或具体版本保存需求。

| 字段       | PostgreSQL 类型 | 可空 | 默认值             | 约束及用途                                                                         |
| ---------- | --------------- | ---- | ------------------ | ---------------------------------------------------------------------------------- |
| id         | uuid            | 否   | gen_random_uuid()  | PK。愿望条目标识                                                                   |
| user_id    | uuid            | 否   | —                  | FK → users.id。用户                                                                |
| oracle_id  | uuid            | 否   | —                  | 跨版本匹配标识                                                                     |
| card_id    | uuid            | 是   | NULL               | FK → 与 oracle_id 组合引用 card_catalog(id, oracle_id)。具体版本；空值表示任意版本 |
| quantity   | integer         | 否   | 1                  | 想要的张数                                                                         |
| created_at | timestamptz(3)  | 否   | now()              | 建档时间                                                                           |
| updated_at | timestamptz(3)  | 否   | now() + 更新触发器 | 最近修改时间                                                                       |

### trade_requests

参与双方针对一个持卡批次发起的单张请求。

| 字段         | PostgreSQL 类型 | 可空 | 默认值             | 约束及用途                   |
| ------------ | --------------- | ---- | ------------------ | ---------------------------- |
| id           | uuid            | 否   | gen_random_uuid()  | PK。请求标识                 |
| requester_id | uuid            | 否   | —                  | FK → users.id。请求人        |
| owner_id     | uuid            | 否   | —                  | FK → users.id。持卡人        |
| item_id      | uuid            | 否   | —                  | FK → items.id。目标批次      |
| quantity     | integer         | 否   | 1                  | 请求张数                     |
| status       | TradeStatus     | 否   | PENDING            | 当前状态                     |
| venue_id     | uuid            | 是   | NULL               | FK → venues.id。公共见面地点 |
| created_at   | timestamptz(3)  | 否   | now()              | 建档时间                     |
| updated_at   | timestamptz(3)  | 否   | now() + 更新触发器 | 最近修改时间                 |
| responded_at | timestamptz(3)  | 是   | NULL               | 响应时间                     |
| completed_at | timestamptz(3)  | 是   | NULL               | 完成时间                     |

### messages

绑定真实请求和发送者的文字历史。

| 字段             | PostgreSQL 类型 | 可空 | 默认值            | 约束及用途                       |
| ---------------- | --------------- | ---- | ----------------- | -------------------------------- |
| id               | uuid            | 否   | gen_random_uuid() | PK。消息标识                     |
| trade_request_id | uuid            | 否   | —                 | FK → trade_requests.id。所属交易 |
| sender_id        | uuid            | 否   | —                 | FK → users.id。发送用户          |
| content          | text            | 否   | —                 | 消息正文                         |
| created_at       | timestamptz(3)  | 否   | now()             | 发送时间                         |

## 完整性与索引

| 表             | 已生效的规则及访问路径                                                                                                                                                                                                                                                                               |
| -------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| areas          | (city,name) 唯一。纬度 −90 至 90，经度 −180 至 180。坐标只描述公开区域中心。                                                                                                                                                                                                                         |
| users          | 邮箱去首尾空格、转小写后保存，唯一且非空字符串。位置共享默认为关闭，启用时必须选择区域。(area_id,location_opt_in) 支持匹配。                                                                                                                                                                         |
| venues         | (area_id,name) 唯一。is_active 供未来地点选择过滤。                                                                                                                                                                                                                                                  |
| card_catalog   | scryfall_id 唯一但可空。(id,oracle_id) 唯一供精确版复合外键使用。索引覆盖 oracle_id、name 和 (set_code,collector_number)；name 另有 pg_trgm GIN 索引供子串搜索。内部 UUID 指定印刷版本。                                                                                                             |
| collections    | (user_id,name) 唯一，包括已归档收藏夹。该索引也支持查询用户收藏。                                                                                                                                                                                                                                    |
| items          | quantity > 0，trade_quantity 在 0 至 quantity 之间。单价和币种同时填写，金额非负且排除 NaN，币种为三位大写字母。按 collection_id、(card_id,trade_quantity) 建索引。                                                                                                                                  |
| wishlist_items | quantity > 0。card_id 为空时按 (user_id,oracle_id) 部分唯一，有值时按 (user_id,card_id) 部分唯一。(card_id,oracle_id) 复合外键保证指定印刷属于该卡。另建 user_id、oracle_id、(card_id,oracle_id) 索引。任意版与指定版可并存。                                                                        |
| trade_requests | 请求人和持卡人不同，quantity = 1。同一请求人对一个批次只有一个 PENDING/ACCEPTED 请求。插入时触发器核对物主；请求双方及目标批次创建后固定。已响应状态要求 responded_at，完成状态与 completed_at 同步，时间先后有检查。索引覆盖 (requester_id,status)、(owner_id,status)、(item_id,status)、venue_id。 |
| messages       | 正文 1–2000 个 PostgreSQL 字符，至少含一个非空白字符。交易和发送者有外键，触发器拒绝非交易方作为发送者。按 (trade_request_id,created_at,id) 读取历史，另有 sender_id 索引。                                                                                                                          |

Finish 取 NONFOIL、FOIL、OTHER、UNKNOWN。Condition 取 NM、LP、MP、HP、DMG、UNKNOWN。TradeStatus 取 PENDING、ACCEPTED、DECLINED、COMPLETED、CANCELLED。

## 服务层仍需实现的约束

- Hardian 的认证服务从会话取得真实用户，业务接口验证访问权。数据库校验消息发送者属于交易，HTTP 层仍须验证当前登录者身份、读权和状态。
- Nearby API 检查双方位置授权、公开区域、未归档收藏夹和批次、正的可交换数量。任意版根据目录 oracle_id 匹配，指定版根据 card_id 匹配，同一结果按 item.id 去重。任意版的 oracle_id 需在写入前检查目录中至少存在一个版本。距离仅为区域中心间的区间。
- Huanyu 与 Nora 在同一 item 锁下处理接受、取消、库存编辑及归档。接受数量不能超过可交换数，有活跃请求时保护归档与跨用户移动。创建时由服务查询物主、验证库存，选择地点时检查 is_active。收藏夹或批次所有权不可通过更新路径转给其他人。状态变化与权限详见 API 合同；完成暂只记录安排结束。
- 导入真实卡牌前验证外部 ID。合成数据使用独立 UUID 及空 scryfall_id。购入金额用于记录个人成本。V2 保存卡牌规则文本、印刷语言及价格快照；购入价与目录报价各自独立。

## 待团队确认的社区扩展

| 候选表 | 候选字段与关系                                                                                                                                                                                                                                                                                      |
| ------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| groups | id UUID PK，name varchar(100) UNIQUE NOT NULL，description text 可空，created_at / updated_at timestamptz NOT NULL DEFAULT now()。                                                                                                                                                                  |
| posts  | id UUID PK，group_id UUID NOT NULL → groups，author_id UUID NOT NULL → users，source_item_id UUID 可空 → items ON DELETE SET NULL，content text NOT NULL，public_card_name / public_image_url text 可空，created_at / updated_at timestamptz NOT NULL DEFAULT now()，archived_at timestamptz 可空。 |

候选索引为 posts(group_id,created_at,id) 和 posts(author_id)。保留关联的小组和作者，分享时仅复制作者同意公开的卡名及图像快照，作者可归档自己的帖子。开放小组无需成员表。本轮迁移只包含前述九张核心表。

迁移历史位于 `backend/prisma/migrations/`。V1 SQL 的 SHA-256 为 `899606491fdc6aaa85a8c06e3df922adcf1f79b7ba6fe5a685b9edc3596cef13`，V2 SQL 的 SHA-256 为 `a1b8ea4e55c5f4d2afeafd7f96250e2f2542e78be4c3efe690535e0541b0f8bb`。
