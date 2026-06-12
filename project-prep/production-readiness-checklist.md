# 正式上线检查清单

## 必须修改

- 修改 `.env` 中的 `ADMIN_PASSWORD`，不要使用 `change-me`。
- 修改 `.env` 中的 `SMS_WEBHOOK_SECRET`，建议至少 24 位随机字符串。
- 修改 `.env` 中的 `ADMIN_SESSION_SECRET`，建议至少 24 位随机字符串，且不要与短信密钥相同。
- 将 `NODE_ENV` 设置为 `production`。
- 确认 `DATABASE_URL` 指向正式数据库或已备份的生产 SQLite 文件。

## 上线前命令

```powershell
corepack pnpm install
corepack pnpm db:push
corepack pnpm db:seed
corepack pnpm verify
corepack pnpm check:prod
```

## 服务检查

- 后端健康检查：`http://127.0.0.1:3001/health`
- 买家领取页：`http://127.0.0.1:5173/`
- 管理后台：`http://127.0.0.1:5173/admin`

## 业务检查

- 后台能登录。
- 后台能新增手机号。
- 买家能创建订单。
- 买家能获取手机号。
- 短信 webhook 能接收验证码。
- 买家能获取验证码。
- 使用到期后维护任务能把订单转为过期并让手机号进入冷却。
- 冷却到期后手机号能自动恢复可用。
