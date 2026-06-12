# 环境安装状态

## 已完成

- D 盘开发目录：`D:\Projects\xianyu-auto-delivery`
- D 盘工具目录：`D:\DevTools`
- npm 全局目录：`D:\DevTools\npm-global`
- npm 缓存目录：`D:\DevTools\npm-cache`
- pnpm store：`D:\DevTools\pnpm-store`
- SQLite：`D:\DevTools\SQLite`
- PostgreSQL：`D:\DevTools\PostgreSQL\17`
- PostgreSQL 数据目录：`D:\DevData\PostgreSQL17\data`
- pgAdmin：`D:\DevTools\PostgreSQL\17\pgAdmin 4\runtime\pgAdmin4.exe`

## 已验证可用

- Node.js
- npm
- pnpm
- Git
- VS Code
- SQLite CLI
- PostgreSQL 服务：`postgresql-xianyu-dev`
- PostgreSQL 连接：`postgres / postgres / 127.0.0.1:5432`

## 需要注意

DB Browser for SQLite 和 DBeaver 通过 winget 安装时受网络影响未完成。当前不阻塞开发：SQLite 可用命令行查看，PostgreSQL 可使用自带 pgAdmin 查看。

MVP 本地开发仍建议先使用 SQLite；PostgreSQL 已可用，可作为后续迁移或正式数据库演练环境。
