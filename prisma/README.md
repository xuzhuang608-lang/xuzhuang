# prisma

数据库模型与迁移目录。

第一版优先使用 SQLite，本地数据库文件位于：

```text
D:\Projects\xianyu-auto-delivery\data\xianyu-dev.sqlite
```

后续正式上线可迁移到 PostgreSQL。

## MVP 核心表

- `admin_user`
- `product_spec`
- `member_phone`
- `pickup_order`
- `sms_code_record`
- `pickup_access_log`
- `phone_status_log`
- `admin_operation_log`

## 初始化基础数据

```text
pnpm db:seed
```

会写入：

- 1小时、2小时、1天三种商品规格
- 默认管理员账号
