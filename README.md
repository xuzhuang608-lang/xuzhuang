# 闲鱼自助发货系统

公考雷达闲鱼自助发货 MVP。当前版本采用“买家自助领取手机号 + 短信验证码中转 + 后台人工兜底”的模式，不直接对接闲鱼订单同步，买家只需输入 18-20 位闲鱼订单号并选择购买规格。

## 当前进度

第二阶段主体功能已完成：

- 买家创建领取订单
- 买家获取手机号
- 短信 webhook 接收验证码
- 买家获取验证码
- 5 分钟未收到验证码后自动释放手机号并允许重试
- 最多 3 次自动重试，超过转人工
- 手机号资源池管理
- 后台订单记录与人工处理
- 后台登录鉴权
- 订单到期后自动过期
- 手机号冷却到期后自动恢复可用
- 分配手机号时校验会员到期时间必须覆盖订单购买时长
- 短信 webhook 支持从短信正文自动识别 4-8 位验证码
- 买家端领取接口带基础 IP/设备防刷限制
- 正式上线前配置检查

## 目录结构

```text
apps/
  web/        前端应用：买家领取页 + 管理后台
  api/        后端 API 服务
packages/
  shared/     前后端共享规则、类型、枚举
prisma/       数据库模型与种子数据
data/         本地 SQLite 数据库文件
project-prep/ 项目前期文档、PRD、环境与上线检查资料
```

## 本地启动

```powershell
corepack pnpm install
corepack pnpm db:push
corepack pnpm db:seed
corepack pnpm local:start
```

如果只启动单侧服务：

```powershell
corepack pnpm dev:web
corepack pnpm dev:api
```

检查或停止本地服务：

```powershell
corepack pnpm local:status
corepack pnpm local:stop
```

## 本地地址

- 买家领取页：`http://127.0.0.1:5173/`
- 管理后台：`http://127.0.0.1:5173/admin`
- 后台登录页：`http://127.0.0.1:5173/admin/login`
- API 健康检查：`http://127.0.0.1:3001/health`

同一 Wi-Fi 下手机访问本机服务时，使用电脑局域网 IP：

```text
买家领取页：http://192.168.31.165:5173/
API：http://192.168.31.165:3001
```

如果电脑 IP 变化，需要同步修改 `.env`：

```text
CORS_ORIGINS
VITE_API_BASE_URL
SmsForwarder Webhook URL
```

## 默认后台账号

本地开发默认账号来自 `.env`：

```text
ADMIN_USERNAME=admin
ADMIN_PASSWORD=change-me
```

正式上线前必须修改默认密码，并运行：

```powershell
corepack pnpm check:prod
```

## 常用命令

```powershell
corepack pnpm verify
corepack pnpm check:env
corepack pnpm check:prod
corepack pnpm local:start
corepack pnpm local:status
corepack pnpm local:stop
corepack pnpm db:push
corepack pnpm db:seed
corepack pnpm db:backup
corepack pnpm db:studio
```

## 数据备份

当前 MVP 使用本地 SQLite 数据库：

```text
data/xianyu-dev.sqlite
```

手动备份：

```powershell
corepack pnpm db:backup
```

备份文件会保存到：

```text
data/backups/
```

并额外生成一份最新备份：

```text
data/backups/xianyu-dev-latest.sqlite
```

## 短信 webhook

短信接收工具需要把手机号和短信内容推送到。`code` 可以直接传；如果不传，系统会尝试从 `content` 中自动提取 4-8 位数字验证码。

当前 SmsForwarder 跑通配置已记录在 `project-prep/smsforwarder-setup.md`。

```text
POST http://127.0.0.1:3001/sms/webhook
```

请求示例：

```json
{
  "phone": "13900000000",
  "content": "公考雷达验证码123456，5分钟内有效",
  "source": "local-sms-forwarder",
  "secret": "replace-me"
}
```

也可以通过请求头传密钥：

```text
x-sms-secret: replace-me
```

### SmsForwarder 推荐配置

国内安卓备用机建议优先使用 SmsForwarder / 短信转发器。发送通道选择 Webhook，方法选择 `POST`，请求体建议配置为：

```json
{
  "phone": "13900000000",
  "msg": "[msg]",
  "source": "SmsForwarder",
  "secret": "replace-me"
}
```

说明：

- `phone` 必须填写这张 SIM 卡对应的会员手机号，系统需要用它匹配手机号池。
- `msg` 使用 SmsForwarder 的短信内容变量；后端也兼容 `content`、`message`、`text`、`body`、`org_content`。
- `secret` 必须和 `.env` 里的 `SMS_WEBHOOK_SECRET` 一致。
- 不建议第一版传 `timestamp` / `receive_time`；后端默认采用服务器收到短信的时间，更不容易受手机时区影响。

## 买家流程

1. 买家进入固定领取链接。
2. 输入 18-20 位闲鱼订单号。
3. 选择购买规格：1小时、2小时、1天。
4. 勾选已付款并同意规则。
5. 获取手机号。
6. 到公考雷达使用该手机号登录并触发验证码。
7. 回领取页获取验证码。
8. 成功显示验证码后开始计算使用时长。

## 风控规则

- 分配手机号时，会员到期时间必须晚于“当前时间 + 订单购买时长”，避免买家刚开始使用就遇到会员过期。
- 买家端订单校验、获取手机号、获取验证码接口会记录 IP 与设备哈希；同一 IP 或同一设备 10 分钟内访问过于频繁时返回 429，提示稍后再试或通过闲鱼留言处理。
- 防刷只保存哈希值，不保存明文 IP 或完整浏览器信息。

## 后台流程

1. 登录管理后台。
2. 在手机号资源池新增可出租会员手机号。
3. 查看订单记录、等待验证码、使用中、需人工等状态。
4. 对异常订单执行重试、关闭、拉黑。
5. 必要时点击维护按钮，手动触发到期订单与冷却手机号处理。

## 自动维护

API 服务启动后每 1 分钟自动执行维护任务：

- 使用到期订单转为 `EXPIRED`
- 对应手机号进入 `COOLDOWN`
- 冷却到期手机号恢复 `AVAILABLE`
- 过期验证码转为 `EXPIRED`

后台也可以手动触发：

```text
POST /admin/maintenance/run
```

该接口需要后台登录 token。
