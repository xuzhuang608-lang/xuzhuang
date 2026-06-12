# 阿里云轻量应用服务器部署指南（公网 IP 版）

本文档用于把当前闲鱼自助发货 MVP 部署到阿里云轻量应用服务器。当前方案不依赖域名，买家和 SmsForwarder 都直接使用服务器公网 IP。

## 一、推荐服务器

```text
产品：阿里云轻量应用服务器
配置：2核2G
系统：Ubuntu 24.04
硬盘：40GiB
公网：1个 IPv4 公网地址
带宽：活动页 200Mbps 峰值即可
域名：暂不购买
```

## 二、需要提前准备的信息

```text
服务器公网 IP：购买后在阿里云控制台查看
服务器登录用户：通常是 root
服务器登录密码：购买时设置或重置
后台账号：admin
后台密码：上线前建议改成 12 位以上
SmsForwarder 手机号：每张 SIM 卡对应一个转发地址
```

## 三、阿里云安全组/防火墙

控制台需要放行：

```text
TCP 22：SSH 远程登录
TCP 80：买家页面、后台页面、API、短信 webhook
```

正式公网访问只需要开放 80。API 的 3001 不建议直接对外开放，由 Nginx 在服务器本机转发。

## 四、服务器初始化命令

登录服务器后执行：

```bash
apt update
apt install -y curl git unzip nginx sqlite3
curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
apt install -y nodejs
corepack enable
node -v
corepack pnpm -v
```

## 五、上传项目

推荐把项目放到：

```text
/opt/xianyu-auto-delivery
```

如果使用压缩包上传：

```bash
mkdir -p /opt/xianyu-auto-delivery
cd /opt/xianyu-auto-delivery
```

上传后确保目录里有：

```text
apps/
packages/
prisma/
project-prep/
package.json
pnpm-lock.yaml
pnpm-workspace.yaml
tsconfig.base.json
```

不要上传本机 `node_modules`，服务器上重新安装依赖。

## 六、生产环境变量

复制模板：

```bash
cp project-prep/deploy/env.production.example .env
```

然后编辑：

```bash
nano .env
```

需要替换：

```text
PUBLIC_SERVER_IP=你的服务器公网IP
ADMIN_PASSWORD=至少12位的新后台密码
SMS_WEBHOOK_SECRET=重新生成的长密钥
ADMIN_SESSION_SECRET=重新生成的长密钥
```

生成密钥可以用：

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"
```

## 七、安装依赖、初始化数据库、构建

```bash
cd /opt/xianyu-auto-delivery
corepack pnpm install --frozen-lockfile
corepack pnpm db:generate
corepack pnpm db:push
corepack pnpm build
corepack pnpm check:prod
```

说明：

```text
check:prod 允许出现 DATABASE_URL 使用 SQLite 的提醒；
但不应再出现后台密码过短、密钥过短、密钥相同等 FAIL。
```

## 八、配置 API 后台服务

复制 systemd 模板：

```bash
cp project-prep/deploy/xianyu-api.service /etc/systemd/system/xianyu-api.service
systemctl daemon-reload
systemctl enable xianyu-api
systemctl start xianyu-api
systemctl status xianyu-api --no-pager
```

本机测试 API：

```bash
curl http://127.0.0.1:3001/health
```

## 九、配置 Nginx

复制 Nginx 模板：

```bash
cp project-prep/deploy/nginx-xianyu-ip.conf /etc/nginx/sites-available/xianyu
ln -sf /etc/nginx/sites-available/xianyu /etc/nginx/sites-enabled/xianyu
rm -f /etc/nginx/sites-enabled/default
nginx -t
systemctl reload nginx
```

公网测试：

```text
http://服务器公网IP/
http://服务器公网IP/admin
http://服务器公网IP/health
http://服务器公网IP/api/health
```

## 十、SmsForwarder 上线地址

将每台安卓手机的 Webhook Server 改为：

```text
http://服务器公网IP/sms/webhook?phone=手机号&secret=SMS_WEBHOOK_SECRET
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

## 十一、上线验证顺序

1. 打开 `http://服务器公网IP/health`，确认 API 正常。
2. 打开 `http://服务器公网IP/`，创建一个 18-20 位测试订单。
3. 后台登录 `http://服务器公网IP/admin`，新增测试手机号。
4. 买家页获取手机号。
5. 手机触发验证码短信。
6. SmsForwarder 转发到公网服务器。
7. 买家页点击获取验证码，确认可以显示。
8. 后台查看订单与日志。

## 十二、日常维护命令

```bash
systemctl status xianyu-api --no-pager
systemctl restart xianyu-api
journalctl -u xianyu-api -n 100 --no-pager
nginx -t
systemctl reload nginx
```
