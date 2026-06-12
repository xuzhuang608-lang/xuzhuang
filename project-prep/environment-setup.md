# 公考雷达闲鱼自动交付系统 - 本地开发环境

本目录用于后续开发 PRD 中的闲鱼自动交付后台系统。

## 已配置工具

- Node.js: 已安装在系统中，可直接使用 `node` / `npm`
- pnpm: 已全局安装，依赖缓存目录为 `D:\DevTools\pnpm-store`
- Git: 已安装，可直接使用 `git`
- VS Code: 已安装，可直接使用 `code`
- SQLite: 已安装在 `D:\DevTools\SQLite`

## 推荐本地开发方案

MVP 阶段建议先使用：

- 后端：Node.js + TypeScript + NestJS 或 Fastify
- 数据库：SQLite 本地开发，后续迁移 PostgreSQL
- ORM：Prisma
- 前端后台：React + Vite + TypeScript

## 目录规划

- `D:\Projects\xianyu-auto-delivery`
  - `data`: 本地数据库文件
  - `project-prep`: 项目前期准备资料

## 数据库

本地 SQLite 数据库建议放在：

```text
D:\Projects\xianyu-auto-delivery\data\xianyu-dev.sqlite
```

环境变量示例见 `project-prep\.env.example`。

## PostgreSQL 状态

PostgreSQL 17 安装器已尝试安装到：

```text
D:\DevTools\PostgreSQL\17
D:\DevData\PostgreSQL17
```

但 EnterpriseDB 安装器在本机出现长时间未完成注册的问题，当前不建议直接依赖它作为开发数据库。后续如需 PostgreSQL，可手动重新运行安装器并确认服务注册完成，或改用 Docker/WSL 方案。

## 后续开发建议

1. 先用 SQLite 完成库存、订单、交付记录、售后记录等核心表设计。
2. 使用 Prisma migration 管理表结构。
3. 等闲鱼/服务商接口权限确认后，再开发真实订单同步和交付模块。
4. 真实上线环境建议使用 PostgreSQL，而不是 SQLite。
