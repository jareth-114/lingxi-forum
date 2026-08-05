'use strict';
/**
 * 灵犀论坛 · 全栈后端
 * 零依赖：Node 内置 http + node:sqlite + node:crypto
 * 运行：node server.js   （默认端口 3000，可用 PORT 环境变量覆盖）
 */

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');

const PORT = Number(process.env.PORT) || 3000;
const ROOT = __dirname;
const PUBLIC_DIR = path.join(ROOT, 'public');
const DATA_DIR = path.join(ROOT, 'data');

fs.mkdirSync(DATA_DIR, { recursive: true });
const db = new DatabaseSync(path.join(DATA_DIR, 'forum.db'));
db.exec('PRAGMA journal_mode = WAL;');

/* ============================== 建表 ============================== */
db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  username      TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  nickname      TEXT NOT NULL,
  avatar        TEXT DEFAULT '',
  bio           TEXT DEFAULT '',
  role          TEXT DEFAULT 'user',
  banned        INTEGER DEFAULT 0,
  created_at    INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS sessions (
  token      TEXT PRIMARY KEY,
  user_id    INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS categories (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  name        TEXT UNIQUE NOT NULL,
  slug        TEXT UNIQUE NOT NULL,
  description TEXT DEFAULT '',
  sort        INTEGER DEFAULT 0
);
CREATE TABLE IF NOT EXISTS posts (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  title       TEXT NOT NULL,
  content     TEXT NOT NULL,
  user_id     INTEGER NOT NULL,
  category_id INTEGER NOT NULL,
  pinned      INTEGER DEFAULT 0,
  views       INTEGER DEFAULT 0,
  created_at  INTEGER NOT NULL,
  updated_at  INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS tags (
  id   INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT UNIQUE NOT NULL
);
CREATE TABLE IF NOT EXISTS post_tags (
  post_id INTEGER NOT NULL,
  tag_id  INTEGER NOT NULL,
  PRIMARY KEY (post_id, tag_id)
);
CREATE TABLE IF NOT EXISTS comments (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  post_id    INTEGER NOT NULL,
  user_id    INTEGER NOT NULL,
  parent_id  INTEGER DEFAULT NULL,
  content    TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS likes (
  user_id    INTEGER NOT NULL,
  post_id    INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, post_id)
);
CREATE TABLE IF NOT EXISTS favorites (
  user_id    INTEGER NOT NULL,
  post_id    INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, post_id)
);
CREATE TABLE IF NOT EXISTS notifications (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id    INTEGER NOT NULL,
  actor_id   INTEGER NOT NULL,
  type       TEXT NOT NULL,
  post_id    INTEGER DEFAULT NULL,
  comment_id INTEGER DEFAULT NULL,
  content    TEXT DEFAULT '',
  read       INTEGER DEFAULT 0,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_posts_cat  ON posts(category_id);
CREATE INDEX IF NOT EXISTS idx_posts_user ON posts(user_id);
CREATE INDEX IF NOT EXISTS idx_comments_post ON comments(post_id);
CREATE INDEX IF NOT EXISTS idx_notify_user ON notifications(user_id, read);
`);

/* ============================== 工具函数 ============================== */
function hashPassword(pw) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(String(pw), salt, 64).toString('hex');
  return `${salt}:${hash}`;
}
function verifyPassword(pw, stored) {
  try {
    const [salt, hash] = String(stored).split(':');
    const calc = crypto.scryptSync(String(pw), salt, 64).toString('hex');
    return crypto.timingSafeEqual(Buffer.from(hash, 'hex'), Buffer.from(calc, 'hex'));
  } catch { return false; }
}
const randToken = () => crypto.randomBytes(32).toString('hex');
const now = () => Date.now();

/* ============================== 演示数据 ============================== */
function seed() {
  const cnt = db.prepare('SELECT COUNT(*) AS c FROM users').get().c;
  if (cnt > 0) return;

  const insCat = db.prepare('INSERT INTO categories (name, slug, description, sort) VALUES (?,?,?,?)');
  [['站务公告', 'announce', '论坛规则、更新日志与官方信息', 0],
   ['技术交流', 'tech', '编程开发、软硬件与一切技术话题', 1],
   ['生活随想', 'life', '日常分享、随笔与碎碎念', 2],
   ['游戏动漫', 'game', '游戏攻略、动漫杂谈与二次元天地', 3],
  ].forEach(c => insCat.run(...c));

  const mkUser = (username, password, nickname, role, bio) => {
    const r = db.prepare('INSERT INTO users (username, password_hash, nickname, bio, role, created_at) VALUES (?,?,?,?,?,?)')
      .run(username, hashPassword(password), nickname, bio, role, now() - 86400000 * Math.floor(Math.random() * 30));
    return Number(r.lastInsertRowid);
  };
  const adminId = mkUser('admin', 'admin123', '站长·灵犀', 'admin', '论坛创始人。有问题欢迎站务区反馈。');
  const devId   = mkUser('dev', 'demo123', '代码君', 'user', '热爱开源的全栈开发者。');
  const starId  = mkUser('star', 'demo123', '星河', 'user', '仰望星空，脚踏实地。');
  const windId  = mkUser('wind', 'demo123', '夜风', 'user', '凌晨四点写代码的人。');

  const catId = slug => db.prepare('SELECT id FROM categories WHERE slug = ?').get(slug).id;
  const mkPost = (title, content, userId, slug, tags, pinned) => {
    const r = db.prepare('INSERT INTO posts (title, content, user_id, category_id, pinned, views, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?)')
      .run(title, content, userId, catId(slug), pinned ? 1 : 0, Math.floor(Math.random() * 300), now() - 3600000 * Math.floor(Math.random() * 200), now());
    const pid = Number(r.lastInsertRowid);
    (tags || []).forEach(t => {
      let row = db.prepare('SELECT id FROM tags WHERE name = ?').get(t);
      let tid;
      if (!row) { tid = Number(db.prepare('INSERT INTO tags (name) VALUES (?)').run(t).lastInsertRowid); }
      else { tid = row.id; }
      db.prepare('INSERT OR IGNORE INTO post_tags (post_id, tag_id) VALUES (?,?)').run(pid, tid);
    });
    return pid;
  };
  const mkComment = (postId, userId, content, parentId) => {
    db.prepare('INSERT INTO comments (post_id, user_id, parent_id, content, created_at) VALUES (?,?,?,?,?)')
      .run(postId, userId, parentId || null, content, now() - 1800000 * Math.floor(Math.random() * 100));
  };

  const p1 = mkPost('【公告】欢迎来到灵犀论坛！', [
    '欢迎每一位来到灵犀论坛的朋友。这里是技术、生活与热爱的聚集地。',
    '',
    '**基本守则：**',
    '- 友善交流，尊重彼此',
    '- 技术帖请尽量给出可复现的信息',
    '- 广告与人身攻击零容忍',
    '',
    '论坛由「站长·灵犀」维护，遇到任何问题请在站务公告板块发帖反馈。祝你玩得开心！'
  ].join('\n'), adminId, 'announce', ['公告', '新人必读'], true);

  const p2 = mkPost('用 Node 内置模块零依赖写一个 Web 服务', [
    '最近在折腾“零依赖”思路：不装任何 npm 包，只用 Node 内置的 `http`、`fs`、`crypto` 就能搭一个带数据库的服务。',
    '',
    '```js',
    "const http = require('node:http');",
    "const { DatabaseSync } = require('node:sqlite');",
    "const db = new DatabaseSync(':memory:');",
    "http.createServer((req, res) => {",
    "  res.end(JSON.stringify(db.prepare('SELECT 1').get()));",
    "}).listen(3000);",
    '```',
    '',
    '好处是部署环境几乎不用装任何东西，坏处是一切都要自己造轮子。大家觉得这种思路值得吗？'
  ].join('\n'), devId, 'tech', ['Node.js', '开源', '零依赖'], false);

  const p3 = mkPost('大家平时都用什么前端框架？', [
    'React、Vue、Svelte、Solid……最近前端圈太热闹了。',
    '',
    '我自己主力是 Vue 3 + Vite，写中后台项目很顺手。但看到 Svelte 5 的 runes 又有点心动。',
    '',
    '你们现在的主力框架是什么？为什么选它？欢迎 @星河 @夜风 也来聊聊～'
  ].join('\n'), devId, 'tech', ['前端', '框架选择'], false);

  const p4 = mkPost('深夜随想：写代码的意义', [
    '凌晨一点，改完一个折磨了两天的 bug，突然有点感慨。',
    '',
    '代码这东西，表面上是一行行符号，背后其实是“把复杂问题拆解清楚”的能力。',
    '',
    '我们写的每一行代码，都在让某个角落的世界变得好用一点点。这可能就是意义所在吧。',
    '',
    '你们是什么时候意识到自己想一直写下去的？'
  ].join('\n'), windId, 'life', ['随笔', '程序员日常'], false);

  const p5 = mkPost('推荐几款最近在玩的独立游戏', [
    '最近 Steam 打折，入了三款独立游戏，都很有味道：',
    '',
    '1. **Hades 2** —— 肉鸽 + 希腊神话，手感一流',
    '2. **Stardew Valley** —— 种田养老，治愈系天花板',
    '3. **Balatro** —— 打牌也能上瘾，建议别熬夜玩',
    '',
    '评论区说说你们最近在玩什么？'
  ].join('\n'), starId, 'game', ['游戏推荐', 'Steam'], false);

  mkComment(p2, starId, '零依赖思路很酷，不过生产环境还是得小心维护成本。', null);
  mkComment(p2, windId, 'sqlite 内置之后确实省事，给楼主点个赞。', null);
  mkComment(p4, devId, '深有同感，调试到凌晨终于跑通的那一刻，是真的快乐。', null);
  mkComment(p5, windId, 'Balatro 我戒了三次都没成功……', null);
  mkComment(p5, devId, '星露谷永远的神，欢迎加入种田大军。', null);
  console.log('[seed] 演示数据已初始化');
}
seed();

/* ============================== HTTP 基础 ============================== */
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8'
};

function send(res, status, obj, headers) {
  const body = JSON.stringify(obj);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', ...headers });
  res.end(body);
}
const ok = (res, data) => send(res, 200, { ok: true, data });
const fail = (res, status, error) => send(res, status, { ok: false, error });

function readBody(req, limit = 2 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', c => {
      size += c.length;
      if (size > limit) { reject(new Error('请求体过大')); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => {
      try { resolve(chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {}); }
      catch { reject(new Error('无效的 JSON')); }
    });
    req.on('error', reject);
  });
}

function getUserByToken(token) {
  if (!token) return null;
  return db.prepare('SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token = ?').get(token) || null;
}

function authUser(req) {
  const h = req.headers.authorization || '';
  return getUserByToken(h.startsWith('Bearer ') ? h.slice(7) : null);
}

/* ============================== 业务助手 ============================== */
function publicUser(u) {
  return {
    id: u.id, username: u.username, nickname: u.nickname,
    avatar: u.avatar, bio: u.bio, role: u.role, banned: !!u.banned,
    created_at: u.created_at
  };
}

function getTagsForPost(postId) {
  return db.prepare('SELECT t.name FROM post_tags pt JOIN tags t ON t.id = pt.tag_id WHERE pt.post_id = ? ORDER BY t.name').all(postId).map(r => r.name);
}

const POST_SELECT = `
  SELECT p.*, u.nickname, u.username, u.avatar, u.role AS author_role, u.banned AS author_banned,
         c.name AS category_name, c.slug AS category_slug,
         (SELECT COUNT(*) FROM comments cm WHERE cm.post_id = p.id) AS comment_count,
         (SELECT COUNT(*) FROM likes l WHERE l.post_id = p.id) AS like_count
  FROM posts p
  JOIN users u ON u.id = p.user_id
  JOIN categories c ON c.id = p.category_id`;

function decoratePost(row, tags, extra) {
  return {
    id: row.id, title: row.title, content: row.content,
    pinned: !!row.pinned, views: row.views,
    created_at: row.created_at, updated_at: row.updated_at,
    author: { id: row.user_id, username: row.username, nickname: row.nickname, avatar: row.avatar, role: row.author_role },
    category: { id: row.category_id, name: row.category_name, slug: row.category_slug },
    tags: tags || [],
    comment_count: row.comment_count, like_count: row.like_count,
    ...extra
  };
}

function listPosts({ categorySlug, tag, sort, page, pageSize, authorId, favoritedBy }) {
  const where = [];
  const params = [];
  if (categorySlug && categorySlug !== 'all') {
    where.push('c.slug = ?'); params.push(categorySlug);
  }
  if (tag) {
    where.push('EXISTS (SELECT 1 FROM post_tags pt JOIN tags t ON t.id = pt.tag_id WHERE pt.post_id = p.id AND t.name = ?)');
    params.push(tag);
  }
  if (authorId) { where.push('p.user_id = ?'); params.push(authorId); }
  if (favoritedBy) {
    where.push('EXISTS (SELECT 1 FROM favorites f WHERE f.post_id = p.id AND f.user_id = ?)');
    params.push(favoritedBy);
  }
  const whereSql = where.length ? 'WHERE ' + where.join(' AND ') : '';
  const order = sort === 'hot'
    ? `ORDER BY p.pinned DESC,
       ((SELECT COUNT(*) FROM likes l WHERE l.post_id = p.id)
        + (SELECT COUNT(*) FROM comments cm WHERE cm.post_id = p.id) * 3) DESC, p.id DESC`
    : 'ORDER BY p.pinned DESC, p.id DESC';

  const total = db.prepare(`SELECT COUNT(*) AS c FROM posts p JOIN categories c ON c.id = p.category_id ${whereSql}`).get(...params).c;
  const rows = db.prepare(`${POST_SELECT} ${whereSql} ${order} LIMIT ? OFFSET ?`).all(...params, pageSize, (page - 1) * pageSize);

  const tagRows = rows.length
    ? db.prepare(`SELECT pt.post_id, t.name FROM post_tags pt JOIN tags t ON t.id = pt.tag_id WHERE pt.post_id IN (${rows.map(() => '?').join(',')})`)
        .all(...rows.map(r => r.id))
    : [];
  const tagsByPost = {};
  tagRows.forEach(t => { (tagsByPost[t.post_id] = tagsByPost[t.post_id] || []).push(t.name); });

  return {
    total,
    page, pageSize, pages: Math.max(1, Math.ceil(total / pageSize)),
    items: rows.map(r => decoratePost(r, tagsByPost[r.id] || []))
  };
}

function notify(userId, actorId, type, content, postId, commentId) {
  if (!userId || userId === actorId) return;
  db.prepare('INSERT INTO notifications (user_id, actor_id, type, post_id, comment_id, content, read, created_at) VALUES (?,?,?,?,?,?,0,?)')
    .run(userId, actorId, type, postId || null, commentId || null, String(content).slice(0, 200), now());
}

function handleMentions(text, actorId, postId, commentId) {
  const seen = new Set();
  const re = /@([\w\u4e00-\u9fa5-]{2,20})/g;
  let m;
  while ((m = re.exec(text)) !== null) {
    if (seen.has(m[1])) continue;
    seen.add(m[1]);
    const target = db.prepare('SELECT id FROM users WHERE username = ?').get(m[1]);
    if (target) notify(target.id, actorId, 'mention', text, postId, commentId);
  }
}

/* ============================== 路由 ============================== */
async function handleApi(req, res, url, user) {
  const method = req.method;
  const seg = url.pathname.split('/').filter(Boolean); // e.g. ['api','posts','3']
  const P = (i, v) => seg[i] === v;
  const num = s => /^\d+$/.test(s) ? Number(s) : null;

  const q = url.searchParams;
  const needAuth = () => {
    if (!user) throw { status: 401, msg: '请先登录' };
    if (user.banned) throw { status: 403, msg: '该账号已被封禁' };
    return user;
  };
  const needAdmin = () => {
    const u = needAuth();
    if (u.role !== 'admin') throw { status: 403, msg: '需要管理员权限' };
    return u;
  };
  const notFound = () => { throw { status: 404, msg: '接口不存在' }; };

  /* ---------- 认证 ---------- */
  if (P(1, 'auth') && method === 'POST' && P(2, 'register')) {
    const b = await readBody(req);
    const username = String(b.username || '').trim();
    const nickname = String(b.nickname || '').trim() || username;
    const password = String(b.password || '');
    if (!/^[\w-]{3,20}$/.test(username)) return fail(res, 400, '用户名需为 3-20 位字母、数字、下划线或连字符');
    if (password.length < 6) return fail(res, 400, '密码至少 6 位');
    if (nickname.length > 20) return fail(res, 400, '昵称最多 20 个字符');
    if (db.prepare('SELECT id FROM users WHERE username = ?').get(username)) return fail(res, 409, '用户名已被注册');
    const r = db.prepare('INSERT INTO users (username, password_hash, nickname, created_at) VALUES (?,?,?,?)')
      .run(username, hashPassword(password), nickname, now());
    const uid = Number(r.lastInsertRowid);
    const token = randToken();
    db.prepare('INSERT INTO sessions (token, user_id, created_at) VALUES (?,?,?)').run(token, uid, now());
    const fresh = db.prepare('SELECT * FROM users WHERE id = ?').get(uid);
    return ok(res, { token, user: publicUser(fresh) });
  }

  if (P(1, 'auth') && method === 'POST' && P(2, 'login')) {
    const b = await readBody(req);
    const u = db.prepare('SELECT * FROM users WHERE username = ?').get(String(b.username || '').trim());
    if (!u || !verifyPassword(b.password, u.password_hash)) return fail(res, 401, '用户名或密码错误');
    if (u.banned) return fail(res, 403, '该账号已被封禁');
    const token = randToken();
    db.prepare('INSERT INTO sessions (token, user_id, created_at) VALUES (?,?,?)').run(token, u.id, now());
    return ok(res, { token, user: publicUser(u) });
  }

  if (P(1, 'auth') && method === 'GET' && P(2, 'me')) {
    if (!user) return fail(res, 401, '未登录');
    return ok(res, publicUser(user));
  }

  if (P(1, 'auth') && method === 'POST' && P(2, 'logout')) {
    const h = req.headers.authorization || '';
    if (h.startsWith('Bearer ')) db.prepare('DELETE FROM sessions WHERE token = ?').run(h.slice(7));
    return ok(res, null);
  }

  /* ---------- 元信息 / 分类 / 标签 ---------- */
  if (P(1, 'meta') && method === 'GET') {
    return ok(res, {
      postCount: db.prepare('SELECT COUNT(*) c FROM posts').get().c,
      userCount: db.prepare('SELECT COUNT(*) c FROM users').get().c,
      commentCount: db.prepare('SELECT COUNT(*) c FROM comments').get().c,
      categories: db.prepare('SELECT * FROM categories ORDER BY sort, id').all()
    });
  }

  if (P(1, 'categories') && method === 'GET') {
    return ok(res, db.prepare('SELECT * FROM categories ORDER BY sort, id').all());
  }

  if (P(1, 'categories') && method === 'POST') {
    needAdmin();
    const b = await readBody(req);
    const name = String(b.name || '').trim();
    const slug = String(b.slug || '').trim().toLowerCase() || name.toLowerCase().replace(/\s+/g, '-');
    if (!name || name.length > 12) return fail(res, 400, '板块名称为 1-12 个字符');
    if (db.prepare('SELECT id FROM categories WHERE slug = ? OR name = ?').get(slug, name)) return fail(res, 409, '板块已存在');
    const r = db.prepare('INSERT INTO categories (name, slug, description, sort) VALUES (?,?,?,?)')
      .run(name, slug, String(b.description || ''), db.prepare('SELECT COUNT(*) c FROM categories').get().c);
    return ok(res, { id: Number(r.lastInsertRowid) });
  }

  if (P(1, 'tags') && method === 'GET') {
    return ok(res, db.prepare(`
      SELECT t.name, COUNT(pt.post_id) AS count
      FROM tags t JOIN post_tags pt ON pt.tag_id = t.id
      GROUP BY t.id ORDER BY count DESC, t.id LIMIT 30`).all());
  }

  /* ---------- 帖子 ---------- */
  if (P(1, 'posts') && method === 'GET' && seg.length === 2) {
    const page = Math.max(1, Number(q.get('page')) || 1);
    const pageSize = Math.min(50, Math.max(1, Number(q.get('pageSize')) || 10));
    const favoritedBy = q.get('favorited') === '1' && user ? user.id : null;
    return ok(res, listPosts({
      categorySlug: q.get('category') || 'all',
      tag: q.get('tag') || null,
      sort: q.get('sort') || 'latest',
      page, pageSize, favoritedBy
    }));
  }

  if (P(1, 'posts') && method === 'POST' && seg.length === 2) {
    needAuth();
    const b = await readBody(req);
    const title = String(b.title || '').trim();
    const content = String(b.content || '').trim();
    const categoryId = Number(b.category_id);
    if (!title || title.length > 80) return fail(res, 400, '标题需为 1-80 个字符');
    if (!content || content.length > 20000) return fail(res, 400, '内容需为 1-20000 个字符');
    const cat = db.prepare('SELECT id FROM categories WHERE id = ?').get(categoryId);
    if (!cat) return fail(res, 400, '板块不存在');
    const tags = (Array.isArray(b.tags) ? b.tags : [])
      .map(t => String(t).trim()).filter(Boolean).slice(0, 8);
    const r = db.prepare('INSERT INTO posts (title, content, user_id, category_id, views, created_at, updated_at) VALUES (?,?,?,?,0,?,?)')
      .run(title, content, user.id, categoryId, now(), now());
    const pid = Number(r.lastInsertRowid);
    tags.forEach(t => {
      let row = db.prepare('SELECT id FROM tags WHERE name = ?').get(t);
      const tid = row ? row.id : Number(db.prepare('INSERT INTO tags (name) VALUES (?)').run(t).lastInsertRowid);
      db.prepare('INSERT OR IGNORE INTO post_tags (post_id, tag_id) VALUES (?,?)').run(pid, tid);
    });
    handleMentions(content, user.id, pid, null);
    return ok(res, { id: pid });
  }

  if (P(1, 'posts') && seg.length >= 3) {
    const pid = num(seg[2]);
    if (pid === null) return notFound();

    if (seg.length === 3 && method === 'GET') { // 详情（顺带浏览数 +1）
      const row = db.prepare(`${POST_SELECT} WHERE p.id = ?`).get(pid);
      if (!row) return fail(res, 404, '帖子不存在');
      db.prepare('UPDATE posts SET views = views + 1 WHERE id = ?').run(pid);
      const liked = user ? !!db.prepare('SELECT 1 FROM likes WHERE user_id = ? AND post_id = ?').get(user.id, pid) : false;
      const favorited = user ? !!db.prepare('SELECT 1 FROM favorites WHERE user_id = ? AND post_id = ?').get(user.id, pid) : false;
      return ok(res, decoratePost(row, getTagsForPost(pid), { liked, favorited }));
    }

    if (seg.length === 3 && method === 'PUT') {
      const u = needAuth();
      const row = db.prepare('SELECT * FROM posts WHERE id = ?').get(pid);
      if (!row) return fail(res, 404, '帖子不存在');
      if (row.user_id !== u.id && u.role !== 'admin') return fail(res, 403, '只能编辑自己的帖子');
      const b = await readBody(req);
      const title = String(b.title ?? row.title).trim();
      const content = String(b.content ?? row.content).trim();
      const categoryId = Number(b.category_id ?? row.category_id);
      if (!title || title.length > 80) return fail(res, 400, '标题需为 1-80 个字符');
      if (!content || content.length > 20000) return fail(res, 400, '内容需为 1-20000 个字符');
      db.prepare('UPDATE posts SET title = ?, content = ?, category_id = ?, updated_at = ? WHERE id = ?')
        .run(title, content, categoryId, now(), pid);
      if (Array.isArray(b.tags)) {
        db.prepare('DELETE FROM post_tags WHERE post_id = ?').run(pid);
        b.tags.map(t => String(t).trim()).filter(Boolean).slice(0, 8).forEach(t => {
          let row2 = db.prepare('SELECT id FROM tags WHERE name = ?').get(t);
          const tid = row2 ? row2.id : Number(db.prepare('INSERT INTO tags (name) VALUES (?)').run(t).lastInsertRowid);
          db.prepare('INSERT OR IGNORE INTO post_tags (post_id, tag_id) VALUES (?,?)').run(pid, tid);
        });
      }
      return ok(res, { id: pid });
    }

    if (seg.length === 3 && method === 'DELETE') {
      const u = needAuth();
      const row = db.prepare('SELECT * FROM posts WHERE id = ?').get(pid);
      if (!row) return fail(res, 404, '帖子不存在');
      if (row.user_id !== u.id && u.role !== 'admin') return fail(res, 403, '只能删除自己的帖子');
      db.exec('BEGIN');
      try {
        db.prepare('DELETE FROM comments WHERE post_id = ?').run(pid);
        db.prepare('DELETE FROM likes WHERE post_id = ?').run(pid);
        db.prepare('DELETE FROM favorites WHERE post_id = ?').run(pid);
        db.prepare('DELETE FROM post_tags WHERE post_id = ?').run(pid);
        db.prepare('DELETE FROM notifications WHERE post_id = ?').run(pid);
        db.prepare('DELETE FROM posts WHERE id = ?').run(pid);
        db.exec('COMMIT');
      } catch (e) { db.exec('ROLLBACK'); throw e; }
      return ok(res, null);
    }

    if (seg.length === 4 && method === 'POST' && P(3, 'like')) {
      const u = needAuth();
      const row = db.prepare('SELECT id FROM posts WHERE id = ?').get(pid);
      if (!row) return fail(res, 404, '帖子不存在');
      const exists = db.prepare('SELECT 1 FROM likes WHERE user_id = ? AND post_id = ?').get(u.id, pid);
      if (exists) db.prepare('DELETE FROM likes WHERE user_id = ? AND post_id = ?').run(u.id, pid);
      else db.prepare('INSERT INTO likes (user_id, post_id, created_at) VALUES (?,?,?)').run(u.id, pid, now());
      const count = db.prepare('SELECT COUNT(*) c FROM likes WHERE post_id = ?').get(pid).c;
      return ok(res, { liked: !exists, count });
    }

    if (seg.length === 4 && method === 'POST' && P(3, 'favorite')) {
      const u = needAuth();
      const row = db.prepare('SELECT id FROM posts WHERE id = ?').get(pid);
      if (!row) return fail(res, 404, '帖子不存在');
      const exists = db.prepare('SELECT 1 FROM favorites WHERE user_id = ? AND post_id = ?').get(u.id, pid);
      if (exists) db.prepare('DELETE FROM favorites WHERE user_id = ? AND post_id = ?').run(u.id, pid);
      else db.prepare('INSERT INTO favorites (user_id, post_id, created_at) VALUES (?,?,?)').run(u.id, pid, now());
      return ok(res, { favorited: !exists });
    }

    if (seg.length === 4 && method === 'POST' && P(3, 'pin')) {
      needAdmin();
      const row = db.prepare('SELECT id FROM posts WHERE id = ?').get(pid);
      if (!row) return fail(res, 404, '帖子不存在');
      db.prepare('UPDATE posts SET pinned = 1 - pinned WHERE id = ?').run(pid);
      return ok(res, null);
    }

    /* ---------- 评论 ---------- */
    if (seg.length === 4 && P(3, 'comments')) {
      if (method === 'GET') {
        const rows = db.prepare(`
          SELECT cm.*, u.nickname, u.username, u.avatar, u.role AS author_role
          FROM comments cm JOIN users u ON u.id = cm.user_id
          WHERE cm.post_id = ? ORDER BY cm.id ASC`).all(pid);
        return ok(res, rows.map(r => ({
          id: r.id, post_id: r.post_id, parent_id: r.parent_id, content: r.content,
          created_at: r.created_at,
          author: { id: r.user_id, username: r.username, nickname: r.nickname, avatar: r.avatar, role: r.author_role }
        })));
      }
      if (method === 'POST') {
        const u = needAuth();
        const row = db.prepare('SELECT user_id FROM posts WHERE id = ?').get(pid);
        if (!row) return fail(res, 404, '帖子不存在');
        const b = await readBody(req);
        const content = String(b.content || '').trim();
        if (!content || content.length > 2000) return fail(res, 400, '评论需为 1-2000 个字符');
        let parent = null;
        if (b.parent_id) {
          parent = db.prepare('SELECT * FROM comments WHERE id = ?').get(Number(b.parent_id));
          if (!parent || parent.post_id !== pid) return fail(res, 400, '回复的评论不存在');
        }
        const r = db.prepare('INSERT INTO comments (post_id, user_id, parent_id, content, created_at) VALUES (?,?,?,?,?)')
          .run(pid, u.id, parent ? parent.id : null, content, now());
        const cid = Number(r.lastInsertRowid);
        handleMentions(content, u.id, pid, cid);
        notify(row.user_id, u.id, 'reply', content, pid, cid);
        if (parent && parent.user_id !== row.user_id) notify(parent.user_id, u.id, 'reply', content, pid, cid);
        return ok(res, { id: cid });
      }
    }

  }

  if (P(1, 'comments') && method === 'DELETE' && seg.length === 3) {
    const u = needAuth();
    const cid = num(seg[2]);
    const row = db.prepare('SELECT * FROM comments WHERE id = ?').get(cid);
    if (!row) return fail(res, 404, '评论不存在');
    if (row.user_id !== u.id && u.role !== 'admin') return fail(res, 403, '只能删除自己的评论');
    db.prepare('DELETE FROM comments WHERE id = ? OR parent_id = ?').run(cid, cid);
    db.prepare('DELETE FROM notifications WHERE comment_id = ?').run(cid);
    return ok(res, null);
  }

  /* ---------- 搜索 ---------- */
  if (P(1, 'search') && method === 'GET') {
    const kw = String(q.get('q') || '').trim();
    const page = Math.max(1, Number(q.get('page')) || 1);
    const pageSize = 10;
    if (!kw) return ok(res, { total: 0, items: [], page: 1, pages: 1 });
    const like = `%${kw}%`;
    const whereSql = `WHERE p.title LIKE ? OR p.content LIKE ?
      OR EXISTS (SELECT 1 FROM post_tags pt JOIN tags t ON t.id = pt.tag_id WHERE pt.post_id = p.id AND t.name LIKE ?)`;
    const total = db.prepare(`SELECT COUNT(*) c FROM posts p ${whereSql}`).get(like, like, like).c;
    const rows = db.prepare(`${POST_SELECT} ${whereSql} ORDER BY p.id DESC LIMIT ? OFFSET ?`).all(like, like, like, pageSize, (page - 1) * pageSize);
    const tagRows = rows.length
      ? db.prepare(`SELECT pt.post_id, t.name FROM post_tags pt JOIN tags t ON t.id = pt.tag_id WHERE pt.post_id IN (${rows.map(() => '?').join(',')})`)
          .all(...rows.map(r => r.id))
      : [];
    const tagsByPost = {};
    tagRows.forEach(t => { (tagsByPost[t.post_id] = tagsByPost[t.post_id] || []).push(t.name); });
    return ok(res, {
      total, page, pages: Math.max(1, Math.ceil(total / pageSize)),
      items: rows.map(r => decoratePost(r, tagsByPost[r.id] || []))
    });
  }

  /* ---------- 用户 ---------- */
  if (P(1, 'users') && method === 'GET' && seg.length === 3) {
    const uid = num(seg[2]);
    const u = db.prepare('SELECT * FROM users WHERE id = ?').get(uid);
    if (!u) return fail(res, 404, '用户不存在');
    const postCount = db.prepare('SELECT COUNT(*) c FROM posts WHERE user_id = ?').get(uid).c;
    const commentCount = db.prepare('SELECT COUNT(*) c FROM comments WHERE user_id = ?').get(uid).c;
    const likeCount = db.prepare('SELECT COUNT(*) c FROM likes l JOIN posts p ON p.id = l.post_id WHERE p.user_id = ?').get(uid).c;
    const posts = listPosts({ page: 1, pageSize: 10, authorId: uid }).items;
    return ok(res, { user: publicUser(u), postCount, commentCount, likeCount, posts });
  }

  if (P(1, 'users') && method === 'PUT' && seg.length === 3 && P(2, 'me')) {
    const u = needAuth();
    const b = await readBody(req);
    const nickname = String(b.nickname ?? u.nickname).trim();
    const bio = String(b.bio ?? u.bio).slice(0, 200);
    if (!nickname || nickname.length > 20) return fail(res, 400, '昵称需为 1-20 个字符');
    db.prepare('UPDATE users SET nickname = ?, bio = ? WHERE id = ?').run(nickname, bio, u.id);
    return ok(res, publicUser(db.prepare('SELECT * FROM users WHERE id = ?').get(u.id)));
  }

  /* ---------- 通知 ---------- */
  if (P(1, 'notifications') && method === 'GET') {
    const u = needAuth();
    const unread = db.prepare('SELECT COUNT(*) c FROM notifications WHERE user_id = ? AND read = 0').get(u.id).c;
    const rows = db.prepare(`
      SELECT n.*, actor.nickname, actor.username, actor.avatar,
             p.title AS post_title
      FROM notifications n
      JOIN users actor ON actor.id = n.actor_id
      LEFT JOIN posts p ON p.id = n.post_id
      WHERE n.user_id = ?
      ORDER BY n.id DESC LIMIT 50`).all(u.id);
    return ok(res, {
      unread,
      items: rows.map(r => ({
        id: r.id, type: r.type, content: r.content, read: !!r.read,
        created_at: r.created_at, post_id: r.post_id, comment_id: r.comment_id, post_title: r.post_title,
        actor: { id: r.actor_id, username: r.username, nickname: r.nickname, avatar: r.avatar }
      }))
    });
  }

  if (P(1, 'notifications') && method === 'POST' && P(2, 'read')) {
    const u = needAuth();
    const b = await readBody(req);
    if (b.id) db.prepare('UPDATE notifications SET read = 1 WHERE id = ? AND user_id = ?').run(Number(b.id), u.id);
    else db.prepare('UPDATE notifications SET read = 1 WHERE user_id = ?').run(u.id);
    return ok(res, null);
  }

  /* ---------- 管理后台 ---------- */
  if (P(1, 'admin') && method === 'GET' && seg.length === 2) {
    needAdmin();
    return ok(res, {
      users: db.prepare('SELECT COUNT(*) c FROM users').get().c,
      posts: db.prepare('SELECT COUNT(*) c FROM posts').get().c,
      comments: db.prepare('SELECT COUNT(*) c FROM comments').get().c,
      todayPosts: db.prepare('SELECT COUNT(*) c FROM posts WHERE created_at > ?').get(now() - 86400000).c,
      topUsers: db.prepare(`
        SELECT u.id, u.nickname, u.username, u.role, u.banned, u.created_at,
               (SELECT COUNT(*) FROM posts p WHERE p.user_id = u.id) AS posts,
               (SELECT COUNT(*) FROM comments cm WHERE cm.user_id = u.id) AS comments
        FROM users u ORDER BY posts + comments DESC LIMIT 8`).all()
    });
  }

  if (P(1, 'admin') && method === 'GET' && P(2, 'users')) {
    needAdmin();
    const page = Math.max(1, Number(q.get('page')) || 1);
    const pageSize = 20;
    const total = db.prepare('SELECT COUNT(*) c FROM users').get().c;
    const rows = db.prepare(`
      SELECT u.id, u.username, u.nickname, u.role, u.banned, u.created_at, u.bio,
             (SELECT COUNT(*) FROM posts p WHERE p.user_id = u.id) AS post_count,
             (SELECT COUNT(*) FROM comments cm WHERE cm.user_id = u.id) AS comment_count
      FROM users u ORDER BY u.id LIMIT ? OFFSET ?`).all(pageSize, (page - 1) * pageSize);
    return ok(res, { total, page, pages: Math.max(1, Math.ceil(total / pageSize)), items: rows });
  }

  if (P(1, 'admin') && method === 'POST' && P(2, 'users') && seg.length === 5 && P(4, 'ban')) {
    const u = needAdmin();
    const uid = num(seg[3]);
    if (uid === u.id) return fail(res, 400, '不能封禁自己');
    db.prepare('UPDATE users SET banned = 1 WHERE id = ?').run(uid);
    db.prepare('DELETE FROM sessions WHERE user_id = ?').run(uid);
    return ok(res, null);
  }
  if (P(1, 'admin') && method === 'POST' && P(2, 'users') && seg.length === 5 && P(4, 'unban')) {
    needAdmin();
    db.prepare('UPDATE users SET banned = 0 WHERE id = ?').run(num(seg[3]));
    return ok(res, null);
  }

  return notFound();
}

/* ============================== 静态资源 ============================== */
function serveStatic(res, urlPath) {
  let pathname = decodeURIComponent(urlPath);
  if (pathname === '/' || pathname === '') pathname = '/index.html';
  const filePath = path.normalize(path.join(PUBLIC_DIR, pathname));
  if (!filePath.startsWith(PUBLIC_DIR)) { send(res, 403, { ok: false, error: '禁止访问' }); return; }
  fs.readFile(filePath, (err, buf) => {
    if (err) { send(res, 404, { ok: false, error: '资源不存在' }); return; }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(filePath).toLowerCase()] || 'application/octet-stream' });
    res.end(buf);
  });
}

/* ============================== 服务器 ============================== */
const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    if (url.pathname.startsWith('/api/')) {
      const user = authUser(req);
      await handleApi(req, res, url, user);
      return;
    }
    if (req.method === 'GET' || req.method === 'HEAD') { serveStatic(res, url.pathname); return; }
    send(res, 405, { ok: false, error: '方法不允许' });
  } catch (e) {
    if (e && e.status) { fail(res, e.status, e.msg); return; }
    console.error('[error]', e);
    send(res, 500, { ok: false, error: '服务器内部错误' });
  }
});

server.listen(PORT, () => {
  console.log('==========================================');
  console.log('  灵犀论坛 · 已启动');
  console.log(`  地址: http://localhost:${PORT}`);
  console.log('  演示账号: admin/admin123 (管理员), dev/demo123, star/demo123, wind/demo123');
  console.log('==========================================');
});
