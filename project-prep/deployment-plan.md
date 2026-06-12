# 后续部署环境预案

## 当前阶段

当前只需要本地开发环境：

- Node.js
- pnpm
- SQLite
- PostgreSQL
- VS Code
- Git

第一版 MVP 可以先在本机开发和测试。

## 正式上线前需要补齐

上线前至少需要：

- 云服务器
- 域名
- HTTPS 证书
- 线上数据库
- 后端服务进程管理
- 日志和备份
- 防火墙和访问控制

## 推荐上线架构

```text
买家手机浏览器
→ HTTPS 域名
→ Nginx / Caddy
→ Node.js 后端服务
→ PostgreSQL 数据库
```

## 云服务器建议

MVP 初期配置可选：

- 2 核 CPU
- 2GB-4GB 内存
- 40GB 以上硬盘
- Windows Server 或 Linux

若无特殊 Windows 依赖，正式部署建议 Linux，稳定、成本低、资料多。

## 数据库建议

本地开发：

```text
SQLite
```

正式上线：

```text
PostgreSQL
```

原因：

- 更适合并发访问
- 更适合长期运行
- 更适合备份和恢复
- 事务能力更强

## 域名与 HTTPS

因为买家会在手机端打开发货链接，正式上线必须使用 HTTPS。

需要准备：

- 一个域名
- HTTPS 证书
- 反向代理配置

可选工具：

- Caddy：自动 HTTPS，配置简单
- Nginx：常见但配置稍复杂

## 进程管理

Node.js 后端上线后需要常驻运行。

可选：

- PM2
- systemd
- Docker

MVP 建议优先使用 PM2 或 systemd。

## 备份策略

上线后必须备份：

- PostgreSQL 数据库
- 环境变量配置
- 上传/导入的手机号资源
- 日志文件

建议：

- 每日自动备份数据库
- 保留最近 7-14 天
- 定期测试恢复

## 暂不需要现在完成的事项

以下内容等 MVP 本地跑通后再做：

- 购买服务器
- 备案或域名解析
- HTTPS 配置
- 正式数据库迁移
- 线上日志监控
- 备份自动化
