# 项目所需环境与安装说明

本文档用于说明闲鱼自助发货项目所需的软件环境、各环境对应的作用，以及在新电脑或服务器上的安装方式。

## 一、环境总览

| 环境/软件 | 用途 | 当前项目是否必须 |
| --- | --- | --- |
| Node.js 22 或更高 LTS | 运行后端 API、构建前端页面、执行项目脚本 | 必须 |
| Corepack + pnpm | 管理前后端依赖、运行项目命令 | 必须 |
| SQLite | 本地 MVP 数据库，保存订单、手机号、验证码、日志 | 必须 |
| Prisma | 数据库模型管理和客户端生成 | 必须 |
| Git | 后续代码备份、服务器拉取代码时使用 | 建议 |
| Nginx | 服务器正式上线时统一转发前端和 API | 上线必须 |
| SmsForwarder | 安卓手机短信转发到系统 webhook | 必须 |
| PowerShell | Windows 本地启动、停止、备份脚本 | Windows 本地必须 |
| PostgreSQL | 后续规模扩大后的数据库替代方案 | 暂不必须 |

## 二、本地 Windows 环境安装

### 1. Node.js

建议安装 Node.js 22 LTS 或更高版本。

安装后检查：

```powershell
node -v
corepack -v
```

### 2. pnpm

项目通过 Corepack 管理 pnpm，不建议单独全局乱装版本。

```powershell
corepack enable
corepack pnpm -v
```

### 3. SQLite

本地 MVP 使用 SQLite 文件数据库：

```text
data/xianyu-dev.sqlite
```

检查命令：

```powershell
sqlite3 --version
```

如果本机没有 SQLite，可以安装 SQLite 命令行工具，或继续使用项目脚本和 Prisma 操作数据库。

### 4. Git

建议安装 Git for Windows，便于后续代码版本管理和服务器部署。

检查命令：

```powershell
git --version
```

## 三、项目初始化步骤

进入项目目录：

```powershell
cd D:\Projects\xianyu-auto-delivery
```

安装依赖：

```powershell
corepack pnpm install
```

生成 Prisma 客户端：

```powershell
corepack pnpm db:generate
```

初始化/同步数据库：

```powershell
corepack pnpm db:push
```

初始化基础数据：

```powershell
corepack pnpm db:seed
```

启动本地服务：

```powershell
corepack pnpm local:start
```

检查本地服务：

```powershell
corepack pnpm local:status
```

停止本地服务：

```powershell
corepack pnpm local:stop
```

## 四、本地访问地址

```text
买家领取页：http://127.0.0.1:5173/
后台管理页：http://127.0.0.1:5173/admin
后台登录页：http://127.0.0.1:5173/admin/login
API 健康检查：http://127.0.0.1:3001/health
```

如果安卓手机和电脑在同一 Wi-Fi，需要使用电脑局域网 IP：

```text
买家领取页：http://电脑局域网IP:5173/
SmsForwarder：http://电脑局域网IP:3001/sms/webhook?phone=手机号&secret=密钥
```

当前测试时曾使用：

```text
http://192.168.31.165:3001/sms/webhook?phone=手机号&secret=SMS_WEBHOOK_SECRET
```

如电脑 IP 变化，需要同步修改：

```text
.env 中的 CORS_ORIGINS
.env 中的 VITE_API_BASE_URL
SmsForwarder 中的 Webhook Server
```

## 五、核心配置文件

项目根目录需要存在 `.env` 文件。本地可参考 `.env.example` 创建：

```powershell
Copy-Item .env.example .env
```

关键配置说明：

| 配置项 | 作用 |
| --- | --- |
| NODE_ENV | 当前运行环境，开发为 development，上线为 production |
| API_HOST / API_PORT | 后端 API 监听地址和端口 |
| WEB_HOST / WEB_PORT | 前端开发服务监听地址和端口 |
| CORS_ORIGINS | 允许访问 API 的前端地址 |
| VITE_API_BASE_URL | 前端请求后端 API 的地址 |
| DATABASE_URL | SQLite 数据库路径或 PostgreSQL 地址 |
| ADMIN_USERNAME | 后台管理员账号 |
| ADMIN_PASSWORD | 后台管理员密码 |
| SMS_WEBHOOK_SECRET | SmsForwarder 请求密钥，同时用于手机号/验证码加密 |
| ADMIN_SESSION_SECRET | 后台登录 token 签名密钥 |
| CODE_WAIT_TIMEOUT_MINUTES | 等待验证码超时时间，建议 5 分钟 |
| GET_CODE_RATE_LIMIT_MAX | 获取验证码接口频控 |
| SMS_WEBHOOK_DEBUG_LOG | 短信 webhook 调试日志，正式上线建议 false |

注意：

```text
.env 不应打包公开，不应发给他人。
SMS_WEBHOOK_SECRET 修改后，已保存的手机号密文可能无法解密，需要重新录入手机号。
```

## 六、安卓短信转发环境

每台安卓手机安装 SmsForwarder，并配置 Webhook 通道。

Webhook Server 示例：

```text
http://电脑或服务器IP:3001/sms/webhook?phone=手机号&secret=SMS_WEBHOOK_SECRET
```

消息模板：

```text
msg=[msg]&source=SmsForwarder
```

Secret：

```text
留空
```

成功应答关键词：

```text
留空
```

转发规则建议：

```text
发送通道：公考雷达
匹配卡槽：不限卡槽
匹配字段：全部
关键词：验证码
启用自定义模板：关闭
启用正则替换内容：关闭
启用该条转发规则：开启
```

手机还需要处理：

```text
关闭省电限制
允许后台运行
允许自启动
保持联网和充电
定期检查转发日志
```

## 七、服务器上线环境

推荐服务器：

```text
阿里云轻量应用服务器
2核2G
Ubuntu 24.04
40GiB 系统盘
1 个公网 IPv4
```

服务器需要安装：

```bash
apt update
apt install -y curl git unzip nginx sqlite3
curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
apt install -y nodejs
corepack enable
```

检查：

```bash
node -v
corepack pnpm -v
nginx -v
sqlite3 --version
```

正式部署资料见：

```text
project-prep/deploy/alicloud-ip-deploy.md
project-prep/deploy/env.production.example
project-prep/deploy/nginx-xianyu-ip.conf
project-prep/deploy/xianyu-api.service
```

## 八、常用检查命令

```powershell
corepack pnpm check:env
corepack pnpm typecheck
corepack pnpm build
corepack pnpm verify
corepack pnpm check:prod
corepack pnpm db:backup
```

上线前至少确认：

```text
typecheck 通过
build 通过
健康检查可访问
SmsForwarder 能成功转发
后台密码不是默认值
短信密钥和后台 session 密钥足够长且不相同
```

## 九、恢复备份包后的使用方式

解压备份包后：

```powershell
cd xianyu-auto-delivery
corepack pnpm install
Copy-Item .env.example .env
```

然后根据实际电脑或服务器修改 `.env`，再执行：

```powershell
corepack pnpm db:generate
corepack pnpm db:push
corepack pnpm db:seed
corepack pnpm local:start
```

如果是服务器部署，按 `project-prep/deploy/alicloud-ip-deploy.md` 执行。
