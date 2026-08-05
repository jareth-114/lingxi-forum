# 灵犀论坛 🧭

一个功能完整的全栈论坛网站，**零依赖**（仅用 Node.js 内置模块实现），深色科技风 UI。

## 技术栈

| 层 | 技术 |
|---|---|
| 后端 | Node.js 内置 `http` + `node:sqlite` + `node:crypto`（无需安装任何 npm 包） |
| 数据库 | SQLite（数据文件自动生成于 `data/forum.db`） |
| 前端 | 原生 HTML / CSS / JavaScript 单页应用（SPA） |

> 要求 Node.js **≥ 22.5**（`node:sqlite` 模块）。

## 快速启动

```bash
cd forum
node server.js          # 默认端口 3000
# 指定端口：PORT=8080 node server.js
```

然后浏览器打开 **http://localhost:3000**

## 演示账号

| 账号 | 密码 | 角色 |
|---|---|---|
| `admin` | `admin123` | 管理员 |
| `dev` / `star` / `wind` | `demo123` | 普通用户 |

## 功能清单

### 用户
- 注册 / 登录 / 退出（scrypt 加盐哈希，token 会话）
- 个人主页（资料、发帖数、获赞数、TA 的帖子）
- 编辑个人简介

### 内容
- 发帖 / 编辑 / 删除（楼主或管理员）
- 板块分类（管理员可新增板块）
- 标签系统（发帖打标签、按标签筛选、热门标签云）
- 楼中楼评论与回复（@用户名 可提及他人）
- 轻量 Markdown：**加粗**、`行内代码`、```代码块```、链接、@提及

### 互动
- 点赞 / 取消点赞
- 收藏 / 我的收藏
- 浏览计数

### 检索
- 全文搜索（标题 / 内容 / 标签）
- 排序：最新 / 热门（置顶帖始终靠前）
- 分页

### 通知
- 帖子被回复、被 @提及 时实时通知
- 未读红点角标、一键已读

### 管理后台（管理员专属）
- 数据概览（用户 / 帖子 / 评论 / 今日新帖）
- 活跃用户 TOP
- 用户封禁 / 解封（封禁即时清除登录态）
- 板块新增

## API 概览（前缀 `/api`）

| 方法 | 路径 | 说明 |
|---|---|---|
| POST | `/auth/register` `/auth/login` `/auth/logout` | 认证 |
| GET | `/auth/me` `/meta` `/categories` `/tags` | 基础信息 |
| GET/POST | `/posts` | 帖子列表 / 发帖 |
| GET/PUT/DELETE | `/posts/:id` | 详情 / 编辑 / 删除 |
| POST | `/posts/:id/like` `/posts/:id/favorite` `/posts/:id/pin` | 点赞 / 收藏 / 置顶（管理员） |
| GET/POST | `/posts/:id/comments` | 评论列表 / 发表评论（支持 `parent_id` 楼中楼） |
| DELETE | `/comments/:id` | 删除评论 |
| GET | `/search?q=` | 搜索 |
| GET | `/users/:id` `PUT /users/me` | 用户 |
| GET/POST | `/notifications` `/notifications/read` | 通知 |
| GET | `/admin` `/admin/users` | 后台统计 / 用户管理 |
| POST | `/admin/users/:id/ban` `/unban` `/categories` | 封禁 / 解封 / 建板块 |

## 项目结构

```
forum/
├── server.js            # 后端：路由、数据库、静态服务（单文件）
├── public/
│   ├── index.html       # 页面骨架（含登录/发帖弹窗）
│   ├── css/style.css    # 深色科技风主题
│   └── js/app.js        # 前端 SPA：路由与全部交互
└── data/                # SQLite 数据文件（首次启动自动生成）
```

## 安全说明

- 密码 scrypt 加盐哈希，绝不存明文
- 全部 SQL 使用参数化预编译语句，防注入
- 静态资源做路径穿越防护
- 前端渲染统一 HTML 转义，防 XSS
- 接口带登录态校验与角色权限控制
