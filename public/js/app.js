'use strict';
/* ============================================================
   灵犀论坛 · 前端 SPA
   ============================================================ */
const state = {
  user: null,
  categories: [],
  meta: null
};

/* ---------- 基础工具 ---------- */
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const timeAgo = ts => {
  const diff = Date.now() - ts;
  const m = Math.floor(diff / 60000);
  if (m < 1) return '刚刚';
  if (m < 60) return `${m} 分钟前`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h} 小时前`;
  const d = Math.floor(h / 24);
  if (d < 30) return `${d} 天前`;
  return new Date(ts).toLocaleDateString('zh-CN');
};
const avatarText = name => { const s = (name || '?').trim(); return s[0] ? s[0].toUpperCase() : '?'; };

function toast(msg, type = 'ok') {
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.textContent = msg;
  $('#toast-wrap').appendChild(el);
  setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 300); }, 2200);
}

async function api(method, url, body) {
  const headers = {};
  const token = localStorage.getItem('token');
  if (token) headers['Authorization'] = 'Bearer ' + token;
  if (body) headers['Content-Type'] = 'application/json';
  const res = await fetch(url, { method, headers, body: body ? JSON.stringify(body) : undefined });
  let data;
  try { data = await res.json(); } catch { data = { ok: false, error: '网络错误' }; }
  if (!data.ok && data.error === '请先登录') {
    openAuthModal('login');
    throw new Error(data.error);
  }
  if (!data.ok) throw new Error(data.error || '请求失败');
  return data.data;
}

/* ---------- 轻量 Markdown 渲染 ---------- */
function renderContent(text) {
  let html = esc(text);
  html = html.replace(/```([\s\S]*?)```/g, (m, code) => `<pre class="code-block"><code>${code.trim()}</code></pre>`);
  html = html.replace(/`([^`\n]+)`/g, '<code class="inline-code">$1</code>');
  html = html.replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>');
  html = html.replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1" target="_blank" rel="noopener noreferrer">$1</a>');
  html = html.replace(/@([\w\u4e00-\u9fa5-]{2,20})/g, '<span class="mention">@$1</span>');
  return html.split(/\n{2,}/).map(p => `<p>${p.replace(/\n/g, '<br>')}</p>`).join('');
}

/* ---------- 图标 ---------- */
const ICONS = {
  reply: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>',
  eye: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>',
  like: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/></svg>',
  star: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="m12 2 3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z"/></svg>',
  bell: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg>',
  clock: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/></svg>'
};

/* ---------- 认证弹窗 ---------- */
function openAuthModal(mode = 'login') {
  $('#auth-modal').classList.remove('hidden');
  switchAuthMode(mode);
}
function closeAuthModal() { $('#auth-modal').classList.add('hidden'); }
function switchAuthMode(mode) {
  document.querySelectorAll('.auth-tab').forEach(t => t.classList.toggle('active', t.dataset.mode === mode));
  $('#field-nickname').style.display = mode === 'register' ? '' : 'none';
  $('#auth-submit').textContent = mode === 'register' ? '注 册' : '登 录';
}
document.querySelectorAll('.auth-tab').forEach(t => t.addEventListener('click', () => switchAuthMode(t.dataset.mode)));
$('#auth-close').addEventListener('click', closeAuthModal);
$('#auth-modal').addEventListener('click', e => { if (e.target === e.currentTarget) closeAuthModal(); });

$('#auth-form').addEventListener('submit', async e => {
  e.preventDefault();
  const mode = document.querySelector('.auth-tab.active').dataset.mode;
  const btn = $('#auth-submit');
  const body = {
    username: $('#auth-username').value.trim(),
    password: $('#auth-password').value
  };
  if (mode === 'register') body.nickname = $('#auth-nickname').value.trim();
  btn.disabled = true; btn.textContent = '请稍候…';
  try {
    const data = await api('POST', `/api/auth/${mode}`, body);
    localStorage.setItem('token', data.token);
    state.user = data.user;
    closeAuthModal();
    renderUserArea();
    toast(mode === 'register' ? '注册成功，欢迎加入灵犀论坛！' : `欢迎回来，${data.user.nickname}`);
    route();
  } catch (err) { toast(err.message, 'err'); }
  btn.disabled = false; btn.textContent = mode === 'register' ? '注 册' : '登 录';
});

/* ---------- 发帖弹窗 ---------- */
let editingPostId = null;
function openPostModal(post) {
  if (!state.user) { openAuthModal('login'); toast('请先登录后再发帖', 'err'); return; }
  editingPostId = post ? post.id : null;
  $('#post-modal').classList.remove('hidden');
  $('#post-modal-title').textContent = post ? '编辑帖子' : '发布新帖';
  $('#post-submit').textContent = post ? '保存修改' : '发布';
  $('#post-category').innerHTML = state.categories.map(c => `<option value="${c.id}">${esc(c.name)}</option>`).join('');
  $('#post-title').value = post ? post.title : '';
  $('#post-tags').value = post ? post.tags.join(', ') : '';
  $('#post-content').value = post ? post.content : '';
}
function closePostModal() { $('#post-modal').classList.add('hidden'); }
$('#post-close').addEventListener('click', closePostModal);
$('#post-modal').addEventListener('click', e => { if (e.target === e.currentTarget) closePostModal(); });

$('#post-form').addEventListener('submit', async e => {
  e.preventDefault();
  const btn = $('#post-submit');
  const body = {
    title: $('#post-title').value.trim(),
    content: $('#post-content').value.trim(),
    category_id: Number($('#post-category').value),
    tags: $('#post-tags').value.split(/[,，]/).map(t => t.trim()).filter(Boolean).slice(0, 8)
  };
  btn.disabled = true;
  try {
    if (editingPostId) {
      await api('PUT', `/api/posts/${editingPostId}`, body);
      toast('已保存修改');
      closePostModal();
      location.hash = `#/post/${editingPostId}`;
    } else {
      const { id } = await api('POST', '/api/posts', body);
      toast('发布成功');
      closePostModal();
      location.hash = `#/post/${id}`;
    }
  } catch (err) { toast(err.message, 'err'); }
  btn.disabled = false;
});

/* ---------- 顶栏 ---------- */
function renderUserArea() {
  const area = $('#user-area');
  if (!state.user) {
    area.innerHTML = `
      <button class="btn btn-sm" onclick="openAuthModal('login')">登录</button>
      <button class="btn btn-sm btn-primary" onclick="openAuthModal('register')">注册</button>`;
    return;
  }
  const u = state.user;
  area.innerHTML = `
    <button class="icon-btn" id="bell-btn" title="通知">
      ${ICONS.bell}<span class="badge hidden" id="bell-badge"></span>
    </button>
    <div class="user-menu" id="user-menu">
      <button class="icon-btn" id="user-menu-btn" style="border-radius:50%; width:34px; height:34px;">
        <span class="avatar sm" style="width:32px;height:32px;">${esc(avatarText(u.nickname))}</span>
      </button>
      <div class="user-menu-panel" id="user-menu-panel">
        <div class="uhead">
          <b>${esc(u.nickname)}</b>
          <span>@${esc(u.username)}${u.role === 'admin' ? ' · 管理员' : ''}</span>
        </div>
        <a href="#/user/${u.id}">👤 个人主页</a>
        <a href="#/favorites">⭐ 我的收藏</a>
        ${u.role === 'admin' ? '<a href="#/admin">🛡️ 管理后台</a>' : ''}
        <a class="logout" href="javascript:void(0)" id="logout-btn">🚪 退出登录</a>
      </div>
    </div>`;
  $('#bell-btn').addEventListener('click', () => { location.hash = '#/notifications'; });
  $('#user-menu-btn').addEventListener('click', e => { e.stopPropagation(); $('#user-menu-panel').classList.toggle('open'); });
  $('#logout-btn').addEventListener('click', async () => {
    try { await api('POST', '/api/auth/logout'); } catch {}
    localStorage.removeItem('token');
    state.user = null;
    renderUserArea();
    toast('已退出登录');
    route();
  });
  document.addEventListener('click', e => {
    const p = $('#user-menu-panel');
    if (p && p.classList.contains('open') && !$('#user-menu').contains(e.target)) p.classList.remove('open');
  });
  loadUnread();
}
async function loadUnread() {
  if (!state.user) return;
  try {
    const { unread } = await api('GET', '/api/notifications');
    const badge = $('#bell-badge');
    if (badge) {
      badge.classList.toggle('hidden', !unread);
      if (unread) badge.textContent = unread > 99 ? '99+' : unread;
    }
  } catch {}
}

/* ---------- 路由 ---------- */
function parseHash() {
  const raw = location.hash.slice(1) || '/home';
  const [path, queryStr] = raw.split('?');
  return { path: path || '/home', parts: path.split('/').filter(Boolean), query: new URLSearchParams(queryStr || '') };
}
const app = $('#app');

function setLoading() { app.innerHTML = '<div class="loading"><div class="spinner"></div>加载中…</div>'; }
function emptyTip(text, sub) {
  return `<div class="empty-tip"><div class="big">${sub || '✦'}</div>${text}</div>`;
}

async function route() {
  const { parts, query } = parseHash();
  const p = parts[0] || 'home';
  setLoading();
  try {
    if (p === 'home') await renderHome(query);
    else if (p === 'post' && parts[1]) await renderPost(parts[1]);
    else if (p === 'new') {
      if (!state.categories.length) { const meta = await api('GET', '/api/meta'); state.categories = meta.categories; }
      openPostModal();
      await renderHome(query);
    }
    else if (p === 'edit' && parts[1]) await renderEdit(parts[1]);
    else if (p === 'search') await renderSearch(query);
    else if (p === 'user' && parts[1]) await renderUser(parts[1]);
    else if (p === 'favorites') await renderFavorites(query);
    else if (p === 'notifications') await renderNotifications();
    else if (p === 'admin') await renderAdmin(query);
    else { location.hash = '#/home'; }
  } catch (err) {
    app.innerHTML = emptyTip(err.message, '⚠️');
  }
  window.scrollTo(0, 0);
}
window.addEventListener('hashchange', route);

/* ---------- 帖子卡片 ---------- */
function postItemHTML(p) {
  return `
  <a class="post-item" href="#/post/${p.id}">
    <div class="p-main">
      <div class="p-title">
        ${p.pinned ? '<span class="badge badge-pin">置顶</span>' : ''}
        <span class="badge badge-cat">${esc(p.category.name)}</span>
        ${p.comment_count >= 10 ? '<span class="badge badge-hot">热</span>' : ''}
        <span>${esc(p.title)}</span>
      </div>
      <div class="p-excerpt">${esc(p.content)}</div>
      <div class="p-meta">
        <a class="author-link" href="#/user/${p.author.id}">
          <span class="avatar sm">${esc(avatarText(p.author.nickname))}</span>
          <span>${esc(p.author.nickname)}${p.author.role === 'admin' ? ' <span class="badge badge-admin">管</span>' : ''}</span>
        </a>
        <span>${timeAgo(p.created_at)}</span>
        ${p.tags.map(t => `<a class="tag" href="#/home?tag=${encodeURIComponent(t)}">#${esc(t)}</a>`).join('')}
      </div>
    </div>
    <div class="p-stats">
      <span title="评论">${ICONS.reply}${p.comment_count}</span>
      <span title="浏览">${ICONS.eye}${p.views}</span>
      <span title="点赞">${ICONS.like}${p.like_count}</span>
    </div>
  </a>`;
}

function pagerHTML(page, pages, base) {
  if (pages <= 1) return '';
  let html = `<div class="pager"><button ${page <= 1 ? 'disabled' : ''} data-p="${page - 1}">‹</button>`;
  const range = [];
  for (let i = 1; i <= pages; i++) if (i === 1 || i === pages || Math.abs(i - page) <= 2) range.push(i);
  let prev = 0;
  range.forEach(i => {
    if (i - prev > 1) html += '<button disabled>…</button>';
    html += `<button class="${i === page ? 'active' : ''}" data-p="${i}">${i}</button>`;
    prev = i;
  });
  html += `<button ${page >= pages ? 'disabled' : ''} data-p="${page + 1}">›</button></div>`;
  setTimeout(() => {
    document.querySelectorAll('.pager button[data-p]').forEach(b => {
      b.addEventListener('click', () => { location.hash = base + (base.includes('?') ? '&' : '?') + `page=${b.dataset.p}`; });
    });
  }, 0);
  return html;
}

/* ---------- 首页 ---------- */
async function renderHome(query) {
  const category = query.get('category') || 'all';
  const tag = query.get('tag') || null;
  const sort = query.get('sort') || 'latest';
  const page = Number(query.get('page')) || 1;

  const [meta, list] = await Promise.all([
    api('GET', '/api/meta'),
    api('GET', `/api/posts?category=${encodeURIComponent(category)}${tag ? `&tag=${encodeURIComponent(tag)}` : ''}&sort=${sort}&page=${page}`)
  ]);
  state.meta = meta;
  state.categories = meta.categories;

  const cats = meta.categories;
  const tabHTML = ['<button class="cat-tab ' + (category === 'all' ? 'active' : '') + '" data-cat="all">全部</button>']
    .concat(cats.map(c => `<button class="cat-tab ${category === c.slug ? 'active' : ''}" data-cat="${c.slug}">${esc(c.name)}</button>`)).join('');

  const tagRow = await api('GET', '/api/tags').then(tags => {
    if (!tags.length) return '';
    return `<div class="tag-cloud"><span class="tag-cloud-t">热门标签</span>` +
      tags.slice(0, 10).map(t => `<a href="#/home?tag=${encodeURIComponent(t.name)}">#${esc(t.name)}</a>`).join('') + `</div>`;
  }).catch(() => '');

  const sortHTML = `
    <div class="sort-tabs">
      <button class="${sort === 'latest' ? 'active' : ''}" data-sort="latest">最新</button>
      <button class="${sort === 'hot' ? 'active' : ''}" data-sort="hot">热门</button>
    </div>`;

  const listHTML = list.items.length
    ? list.items.map(postItemHTML).join('')
    : emptyTip(tag ? `没有「${esc(tag)}」标签下的帖子` : category === 'all' ? '还没有帖子，来发第一帖吧！' : '这个板块还没有帖子，来发第一帖吧！', '🌱');

  app.innerHTML = `
    <section class="hero">
      <h1>欢迎来到 <em>灵犀论坛</em></h1>
      <p>技术、生活与热爱的聚集地。分享你的见解，遇见有趣的灵魂。</p>
      <div class="hero-stats">
        <div><div class="num">${meta.postCount}</div><div class="lbl">帖子</div></div>
        <div><div class="num">${meta.userCount}</div><div class="lbl">用户</div></div>
        <div><div class="num">${meta.commentCount}</div><div class="lbl">评论</div></div>
      </div>
      <button class="btn btn-primary" id="hero-post-btn">✎ 发布新帖</button>
    </section>
    <div class="cat-tabs" id="cat-tabs">${tabHTML}</div>
    ${tag ? `<div class="tag-cloud"><a href="#/home">✕ 清除标签筛选</a></div>` : ''}
    ${tagRow}
    ${sortHTML}
    ${listHTML}
    ${pagerHTML(page, list.pages, `#/home?category=${encodeURIComponent(category)}${tag ? `&tag=${encodeURIComponent(tag)}` : ''}&sort=${sort}`)}`;

  document.querySelectorAll('#cat-tabs .cat-tab').forEach(b => {
    b.addEventListener('click', () => { location.hash = `#/home?category=${b.dataset.cat}`; });
  });
  document.querySelectorAll('.sort-tabs button').forEach(b => {
    b.addEventListener('click', () => { location.hash = `#/home?category=${encodeURIComponent(category)}${tag ? `&tag=${encodeURIComponent(tag)}` : ''}&sort=${b.dataset.sort}`; });
  });
  $('#hero-post-btn').addEventListener('click', () => openPostModal());
}

/* ---------- 帖子详情 ---------- */
async function renderPost(id) {
  const post = await api('GET', `/api/posts/${id}`);
  const comments = await api('GET', `/api/posts/${id}/comments`);

  const author = post.author;
  app.innerHTML = `
  <div class="post-detail">
    <div class="card">
      <div>
        ${post.pinned ? '<span class="badge badge-pin">置顶</span> ' : ''}
        <span class="badge badge-cat">${esc(post.category.name)}</span>
        <span class="badge ${post.author.role === 'admin' ? 'badge-admin' : ''}" style="${post.author.role !== 'admin' ? 'display:none' : ''}">管理员</span>
      </div>
      <h1>${esc(post.title)}</h1>
      <div class="p-meta">
        <a class="author-link" href="#/user/${author.id}">
          <span class="avatar sm">${esc(avatarText(author.nickname))}</span>
          <span><b>${esc(author.nickname)}</b> @${esc(author.username)}</span>
        </a>
        <span>${ICONS.clock} ${timeAgo(post.created_at)}</span>
        <span>${ICONS.eye} ${post.views} 浏览</span>
        <span>${ICONS.reply} ${comments.length} 评论</span>
        ${post.author.id === (state.user && state.user.id) || (state.user && state.user.role === 'admin') ? `
          <a class="btn btn-sm btn-ghost" href="#/edit/${post.id}">编辑</a>
          <button class="btn btn-sm btn-ghost btn-danger" id="del-post-btn">删除</button>` : ''}
      </div>
      <div class="post-content">${renderContent(post.content)}</div>
      ${post.tags.length ? `<div class="tags">${post.tags.map(t => `<a class="tag" href="#/home?tag=${encodeURIComponent(t)}">#${esc(t)}</a>`).join('')}</div>` : ''}
      <div class="action-bar">
        <button class="action-btn like ${post.liked ? 'on' : ''}" id="like-btn">${ICONS.like}<span class="count">${post.like_count}</span> 点赞</button>
        <button class="action-btn fav ${post.favorited ? 'on' : ''}" id="fav-btn">${ICONS.star}<span>${post.favorited ? '已收藏' : '收藏'}</span></button>
        <button class="action-btn" id="share-btn">🔗 复制链接</button>
      </div>
    </div>

    <div class="comment-section card">
      <div class="panel-title">${comments.length ? `全部评论 <span style="color:var(--accent);font-family:var(--mono)">${comments.length}</span>` : '评论'}</div>
      <div class="comment-box">
        ${state.user ? `
          <span class="avatar">${esc(avatarText(state.user.nickname))}</span>
          <textarea id="comment-text" placeholder="友善评论，理性发言…（支持 @用户名 提及、` + '`行内代码`' + `）"></textarea>
          <div style="display:flex;flex-direction:column;justify-content:space-between;align-items:flex-end">
            <button class="btn btn-sm btn-primary" id="comment-submit" style="width:86px">发布</button>
          </div>` : `
          <div class="empty-tip" style="padding:14px">登录后即可参与讨论
            <button class="btn btn-sm btn-primary" style="margin-left:10px" id="comment-login">去登录</button>
          </div>`}
      </div>
      <div id="comment-list">${renderCommentTree(comments, post.id)}</div>
    </div>
  </div>`;

  $('#like-btn').addEventListener('click', async () => {
    if (!state.user) { openAuthModal(); toast('请先登录', 'err'); return; }
    try {
      const { liked, count } = await api('POST', `/api/posts/${id}/like`);
      const btn = $('#like-btn');
      btn.classList.toggle('on', liked);
      btn.querySelector('.count').textContent = count;
      toast(liked ? '已点赞' : '已取消点赞');
    } catch (e) { toast(e.message, 'err'); }
  });
  $('#fav-btn').addEventListener('click', async () => {
    if (!state.user) { openAuthModal(); toast('请先登录', 'err'); return; }
    try {
      const { favorited } = await api('POST', `/api/posts/${id}/favorite`);
      const btn = $('#fav-btn');
      btn.classList.toggle('on', favorited);
      btn.querySelector('span:last-child').textContent = favorited ? '已收藏' : '收藏';
      toast(favorited ? '已加入收藏' : '已取消收藏');
    } catch (e) { toast(e.message, 'err'); }
  });
  $('#share-btn').addEventListener('click', () => {
    navigator.clipboard.writeText(location.href).then(() => toast('链接已复制'));
  });
  const delBtn = $('#del-post-btn');
  if (delBtn) delBtn.addEventListener('click', async () => {
    if (!confirm('确定删除这篇帖子吗？此操作不可恢复。')) return;
    try { await api('DELETE', `/api/posts/${id}`); toast('帖子已删除'); location.hash = '#/home'; }
    catch (e) { toast(e.message, 'err'); }
  });
  const submit = $('#comment-submit');
  if (submit) submit.addEventListener('click', async () => {
    const text = $('#comment-text').value.trim();
    if (!text) return toast('评论内容不能为空', 'err');
    submit.disabled = true;
    try {
      await api('POST', `/api/posts/${id}/comments`, { content: text });
      $('#comment-text').value = '';
      toast('评论成功');
      loadComments(id);
      loadUnread();
    } catch (e) { toast(e.message, 'err'); }
    submit.disabled = false;
  });
  const loginBtn = $('#comment-login');
  if (loginBtn) loginBtn.addEventListener('click', () => openAuthModal('login'));
}

async function loadComments(postId) {
  const comments = await api('GET', `/api/posts/${postId}/comments`);
  const list = $('#comment-list');
  if (list) list.innerHTML = renderCommentTree(comments, postId);
  bindCommentActions(postId);
}

function renderCommentTree(comments, postId) {
  if (!comments.length) return `<div class="empty-tip" style="padding:18px">还没有评论，快来抢沙发～</div>`;
  const map = {};
  comments.forEach(c => { map[c.id] = c; c.children = []; });
  const roots = [];
  comments.forEach(c => { if (c.parent_id && map[c.parent_id]) map[c.parent_id].children.push(c); else roots.push(c); });
  const renderOne = (c, depth) => `
    <div class="comment-item" id="comment-${c.id}">
      <div class="comment-head">
        <a class="author-link" href="#/user/${c.author.id}">
          <span class="avatar sm">${esc(avatarText(c.author.nickname))}</span>
          <span>${esc(c.author.nickname)}${c.author.role === 'admin' ? ' <span class="badge badge-admin">管</span>' : ''}</span>
        </a>
        <span>回复${c.parent_id ? ` <a href="#comment-${c.parent_id}" style="color:var(--accent)">#${c.parent_id}</a>` : ''}</span>
        <time>${timeAgo(c.created_at)}</time>
        ${(state.user && (state.user.id === c.author.id || state.user.role === 'admin')) ? `<button class="comment-del" data-cid="${c.id}" style="background:none;border:none;color:var(--text-faint);cursor:pointer;font-size:12px;margin-left:auto">删除</button>` : ''}
      </div>
      <div class="comment-body${depth > 0 ? ' comment-reply-depth' : ''}">${renderContent(c.content)}</div>
      <div class="comment-actions">
        <button class="comment-reply-btn" data-cid="${c.id}" data-name="${esc(c.author.username)}">回复</button>
      </div>
      ${c.children.length ? c.children.map(ch => renderOne(ch, depth + 1)).join('') : ''}
    </div>`;
  return roots.map(r => renderOne(r, 0)).join('');
}

function bindCommentActions(postId) {
  document.querySelectorAll('.comment-reply-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      if (!state.user) { openAuthModal(); toast('请先登录', 'err'); return; }
      const cid = btn.dataset.cid;
      const existing = document.querySelector('.comment-reply.active');
      if (existing) existing.remove();
      const wrap = document.createElement('div');
      wrap.className = 'comment-reply active';
      wrap.innerHTML = `
        <span class="avatar sm">${esc(avatarText(state.user.nickname))}</span>
        <input placeholder="回复 @${btn.dataset.name}…" maxlength="2000">
        <button class="btn btn-sm btn-primary">发布</button>
        <button class="btn btn-sm" data-cancel>取消</button>`;
      btn.closest('.comment-item').appendChild(wrap);
      const input = wrap.querySelector('input');
      const submitBtn = wrap.querySelector('button.btn-primary');
      const doSubmit = async () => {
        const text = input.value.trim();
        if (!text) return toast('内容不能为空', 'err');
        try {
          await api('POST', `/api/posts/${postId}/comments`, { content: text, parent_id: Number(cid) });
          toast('回复成功');
          loadComments(postId);
          loadUnread();
        } catch (e) { toast(e.message, 'err'); }
      };
      submitBtn.addEventListener('click', doSubmit);
      input.addEventListener('keydown', e => { if (e.key === 'Enter') doSubmit(); });
      wrap.querySelector('[data-cancel]').addEventListener('click', () => wrap.remove());
      input.focus();
    });
  });
  document.querySelectorAll('.comment-del').forEach(btn => {
    btn.addEventListener('click', async () => {
      if (!confirm('删除这条评论？')) return;
      try { await api('DELETE', `/api/comments/${btn.dataset.cid}`); toast('评论已删除'); loadComments(postId); }
      catch (e) { toast(e.message, 'err'); }
    });
  });
}

/* ---------- 编辑帖子 ---------- */
async function renderEdit(id) {
  const post = await api('GET', `/api/posts/${id}`);
  if (!state.user) { openAuthModal(); return; }
  if (post.author.id !== state.user.id && state.user.role !== 'admin') {
    app.innerHTML = emptyTip('你没有权限编辑这篇帖子', '🚫');
    return;
  }
  state.categories = state.categories.length ? state.categories : (await api('GET', '/api/meta')).categories;
  openPostModal(post);
  app.innerHTML = '<div class="empty-tip">正在打开编辑器…</div>';
}

/* ---------- 搜索 ---------- */
async function renderSearch(query) {
  const kw = query.get('q') || '';
  const page = Number(query.get('page')) || 1;
  $('#search-input').value = kw;
  let result = { total: 0, items: [], pages: 1, page: 1 };
  if (kw) result = await api('GET', `/api/search?q=${encodeURIComponent(kw)}&page=${page}`);
  app.innerHTML = `
    <div class="card">
      <div class="panel-title">搜索「${esc(kw || '未输入关键词')}」<span style="color:var(--text-faint);font-weight:400">共 ${result.total} 条结果</span></div>
      ${result.items.length
        ? result.items.map(postItemHTML).join('')
        : (kw ? emptyTip('没有找到相关帖子，换个关键词试试？', '🔍') : emptyTip('输入关键词开始搜索', '🔍'))}
      ${pagerHTML(page, result.pages, `#/search?q=${encodeURIComponent(kw)}`)}
    </div>`;
}

/* ---------- 用户主页 ---------- */
async function renderUser(id) {
  const data = await api('GET', `/api/users/${id}`);
  const u = data.user;
  const isMe = state.user && state.user.id === u.id;
  const postsHTML = data.posts.length
    ? data.posts.map(postItemHTML).join('')
    : emptyTip('这个人还没有发过帖子', '🌵');
  app.innerHTML = `
    <div class="card profile-head">
      <span class="avatar">${esc(avatarText(u.nickname))}</span>
      <div style="flex:1">
        <h2>${esc(u.nickname)} ${u.role === 'admin' ? '<span class="badge badge-admin">管理员</span>' : ''}</h2>
        <div class="p-username">@${esc(u.username)} · 注册于 ${new Date(u.created_at).toLocaleDateString('zh-CN')}</div>
        ${u.bio ? `<div class="p-bio">${esc(u.bio)}</div>` : ''}
        <div class="profile-stats">
          <div><div class="num">${data.postCount}</div><div class="lbl">帖子</div></div>
          <div><div class="num">${data.commentCount}</div><div class="lbl">评论</div></div>
          <div><div class="num">${data.likeCount}</div><div class="lbl">获赞</div></div>
        </div>
      </div>
      ${isMe ? '<button class="btn btn-sm" id="edit-profile-btn">编辑资料</button>' : ''}
    </div>
    <div class="panel-title" style="margin:24px 0 14px">TA 的帖子</div>
    ${postsHTML}`;

  const editBtn = $('#edit-profile-btn');
  if (editBtn) {
    editBtn.addEventListener('click', async () => {
      const bio = prompt('一句话介绍自己（200 字以内）：', u.bio || '');
      if (bio === null) return;
      try {
        const updated = await api('PUT', '/api/users/me', { bio, nickname: u.nickname });
        state.user = { ...state.user, ...updated };
        renderUserArea();
        toast('资料已更新');
        route();
      } catch (e) { toast(e.message, 'err'); }
    });
  }
}

/* ---------- 我的收藏 ---------- */
async function renderFavorites(query) {
  if (!state.user) { openAuthModal(); toast('请先登录', 'err'); return; }
  const page = Number(query.get('page')) || 1;
  const list = await api('GET', `/api/posts?favorited=1&page=${page}`);
  app.innerHTML = `
    <div class="card">
      <div class="panel-title">我的收藏 <span style="color:var(--text-faint);font-weight:400">共 ${list.total} 篇</span></div>
      ${list.items.length ? list.items.map(postItemHTML).join('') : emptyTip('还没有收藏任何帖子，看到喜欢的点个 ★ 吧', '⭐')}
      ${pagerHTML(page, list.pages, '#/favorites')}
    </div>`;
}

/* ---------- 通知 ---------- */
async function renderNotifications() {
  if (!state.user) { openAuthModal(); toast('请先登录', 'err'); return; }
  const data = await api('GET', '/api/notifications');
  await api('POST', '/api/notifications/read', {});
  loadUnread();
  const typeName = { reply: '回复', mention: '提及' };
  app.innerHTML = `
    <div class="card">
      <div class="panel-title">消息通知 <span style="color:var(--text-faint);font-weight:400">${data.items.length ? `${data.unread} 条未读` : ''}</span></div>
      ${data.items.length
        ? data.items.map(n => `
          <div class="notify-item ${n.read ? '' : 'unread'}" onclick="location.hash='#/post/${n.post_id || ''}'">
            <span class="avatar sm">${esc(avatarText(n.actor.nickname))}</span>
            <div class="n-body">
              <span><b>${esc(n.actor.nickname)}</b> ${n.type === 'mention' ? '在内容中提及了你' : '回复了你的帖子'}
                <span class="mono" style="font-size:12px">${timeAgo(n.created_at)}</span></span>
              <div class="n-text">${esc(n.content)}</div>
              ${n.post_title ? `<div class="n-title">📄 ${esc(n.post_title)}</div>` : ''}
            </div>
          </div>`).join('')
        : emptyTip('暂无消息通知', '🔕')}
    </div>`;
}

/* ---------- 管理后台 ---------- */
async function renderAdmin(query) {
  if (!state.user || state.user.role !== 'admin') {
    app.innerHTML = emptyTip('需要管理员权限', '🛡️');
    return;
  }
  const stats = await api('GET', '/api/admin');
  const usersData = await api('GET', '/api/admin/users?page=1');
  if (!state.categories.length) { state.categories = (await api('GET', '/api/meta')).categories; }

  app.innerHTML = `
    <div class="card">
      <div class="panel-title">🛡️ 管理后台 · 概览</div>
      <div class="admin-grid">
        <div class="admin-stat"><div class="num">${stats.users}</div><div class="lbl">注册用户</div></div>
        <div class="admin-stat"><div class="num">${stats.posts}</div><div class="lbl">帖子总数</div></div>
        <div class="admin-stat"><div class="num">${stats.comments}</div><div class="lbl">评论总数</div></div>
        <div class="admin-stat"><div class="num">${stats.todayPosts}</div><div class="lbl">今日新帖</div></div>
      </div>
      <div class="panel-title" style="margin-top:22px">活跃用户 TOP</div>
      <div class="table-wrap">
        <table>
          <tr><th>用户</th><th>角色</th><th>帖子</th><th>评论</th><th>状态</th></tr>
          ${stats.topUsers.map(u => `
            <tr>
              <td><b>${esc(u.nickname)}</b> <span class="mono">@${esc(u.username)}</span></td>
              <td>${u.role === 'admin' ? '<span style="color:var(--danger)">管理员</span>' : '普通用户'}</td>
              <td>${u.posts}</td><td>${u.comments}</td>
              <td class="${u.banned ? 'banned-tag' : 'status-on'}">${u.banned ? '已封禁' : '正常'}</td>
            </tr>`).join('')}
        </table>
      </div>
    </div>
    <div class="card" style="margin-top:16px">
      <div class="panel-title">👥 用户管理</div>
      <div class="table-wrap">
        <table>
          <tr><th>ID</th><th>用户</th><th>角色</th><th>帖子/评论</th><th>状态</th><th>操作</th></tr>
          ${usersData.items.map(u => `
            <tr>
              <td class="mono">${u.id}</td>
              <td><b>${esc(u.nickname)}</b> <span class="mono">@${esc(u.username)}</span></td>
              <td>${u.role === 'admin' ? '<span style="color:var(--danger)">管理员</span>' : '用户'}</td>
              <td class="mono">${u.post_count} / ${u.comment_count}</td>
              <td class="${u.banned ? 'banned-tag' : 'status-on'}">${u.banned ? '已封禁' : '正常'}</td>
              <td>
                ${u.role !== 'admin' ? (u.banned
                  ? `<button class="btn btn-sm admin-unban" data-id="${u.id}">解封</button>`
                  : `<button class="btn btn-sm btn-danger admin-ban" data-id="${u.id}">封禁</button>`) : '<span class="status-off">—</span>'}
              </td>
            </tr>`).join('')}
        </table>
      </div>
    </div>
    <div class="card" style="margin-top:16px">
      <div class="panel-title">📁 板块管理</div>
      <form id="cat-form" style="display:flex;gap:10px;flex-wrap:wrap;align-items:flex-end">
        <div class="field" style="margin:0"><label>板块名称</label><input class="input" id="cat-name" maxlength="12" placeholder="如：资源分享" style="width:200px"></div>
        <div class="field" style="margin:0"><label>描述</label><input class="input" id="cat-desc" maxlength="40" placeholder="板块简介" style="width:280px"></div>
        <button class="btn btn-primary btn-sm">添加板块</button>
      </form>
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:14px">
        ${state.categories.map(c => `<span class="badge badge-cat" style="font-size:13px;padding:5px 12px">${esc(c.name)}</span>`).join('')}
      </div>
    </div>`;

  document.querySelectorAll('.admin-ban').forEach(b => b.addEventListener('click', async () => {
    if (!confirm('确定封禁该用户？其登录态将被立即清除。')) return;
    try { await api('POST', `/api/admin/users/${b.dataset.id}/ban`); toast('已封禁'); route(); } catch (e) { toast(e.message, 'err'); }
  }));
  document.querySelectorAll('.admin-unban').forEach(b => b.addEventListener('click', async () => {
    try { await api('POST', `/api/admin/users/${b.dataset.id}/unban`); toast('已解封'); route(); } catch (e) { toast(e.message, 'err'); }
  }));
  $('#cat-form').addEventListener('submit', async e => {
    e.preventDefault();
    try {
      await api('POST', '/api/categories', { name: $('#cat-name').value.trim(), description: $('#cat-desc').value.trim() });
      toast('板块已添加');
      route();
    } catch (err) { toast(err.message, 'err'); }
  });
}

/* ---------- 搜索框 ---------- */
$('#search-form').addEventListener('submit', e => {
  e.preventDefault();
  const kw = $('#search-input').value.trim();
  location.hash = kw ? `#/search?q=${encodeURIComponent(kw)}` : '#/search';
});

/* ---------- 初始化 ---------- */
(async function init() {
  const token = localStorage.getItem('token');
  if (token) {
    try { state.user = await api('GET', '/api/auth/me'); }
    catch { localStorage.removeItem('token'); }
  }
  renderUserArea();
  if (!location.hash) location.hash = '#/home';
  route();
})();
