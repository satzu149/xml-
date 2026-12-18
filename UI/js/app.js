'use strict';

var state = {
  token: localStorage.getItem('xml_book_token') || '',
  me: null,
  xsl: '',
  books: [],
  myBooks: [],
  rows: [],
  page: 1,
  editId: ''
};

function el(id) { return document.getElementById(id); }

var toastTimer = null;
function showToast(text) {
  var box = el('toast');
  box.textContent = text;
  box.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(function () { box.hidden = true; }, 2400);
}

function api(path, options) {
  options = options || {};
  var isXml = !!options.xml;
  var headers = { 'Content-Type': isXml ? 'application/xml; charset=utf-8' : 'application/json' };
  if (state.token) headers.Authorization = 'Bearer ' + state.token;

  return fetch(path, {
    method: options.method || 'GET',
    headers: headers,
    body: isXml ? options.xml : (options.body ? JSON.stringify(options.body) : undefined)
  }).then(function (res) {
    var type = res.headers.get('content-type') || '';
    if (type.indexOf('json') >= 0) {
      return res.json().then(function (data) {
        if (!res.ok) throw new Error(data.msg || '请求失败');
        return data;
      });
    }
    if (!res.ok) throw new Error('请求失败（' + res.status + '）');
    return res.text();
  });
}

/* ---------------------------------------------------------------- XML 封装 */
function escapeXml(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&apos;');
}

// 前端把表单数据封装成 XML 数据格式（课程要求）
function buildBookXml(fields) {
  var keys = ['title', 'author', 'category', 'price', 'condition', 'contact', 'status', 'desc'];
  return '<?xml version="1.0" encoding="UTF-8"?>\n' +
    '<book>\n' + keys.map(function (k) {
      return '  <' + k + '>' + escapeXml(fields[k]) + '</' + k + '>';
    }).join('\n') + '\n</book>';
}

function escapeHtml(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

// 浏览器不支持 XSLTProcessor 时的降级渲染：用 JS 生成与 books.xsl 相同结构的表格
function renderBooksFallback(field, order) {
  var list = state.books.slice();
  var numeric = field === 'price';
  list.sort(function (a, b) {
    var va = numeric ? (Number(a[field]) || 0) : String(a[field] || '');
    var vb = numeric ? (Number(b[field]) || 0) : String(b[field] || '');
    var r = va < vb ? -1 : (va > vb ? 1 : 0);
    return order === 'descending' ? -r : r;
  });

  var rows = list.map(function (b) {
    var id = escapeHtml(b.id);
    return '<tr>' +
      '<td class="mono">' + id + '</td>' +
      '<td>' + escapeHtml(b.title) + '</td>' +
      '<td>' + escapeHtml(b.author) + '</td>' +
      '<td>' + escapeHtml(b.category) + '</td>' +
      '<td class="price">' + Number(b.price || 0).toFixed(2) + '</td>' +
      '<td>' + escapeHtml(b.condition) + '</td>' +
      '<td>' + escapeHtml(b.seller) + '</td>' +
      '<td>' + escapeHtml(b.publishDate) + '</td>' +
      '<td><span class="status">' + escapeHtml(b.status) + '</span></td>' +
      '<td class="ops">' +
      '<button type="button" class="link" data-act="view" data-id="' + id + '">查看</button>' +
      '<button type="button" class="link" data-act="keep" data-id="' + id + '">收藏</button>' +
      '</td></tr>';
  }).join('');

  el('bookTable').innerHTML = '<table class="book-table"><thead><tr>' +
    '<th>编号</th><th>书名</th><th>作者</th><th>分类</th><th>价格（元）</th>' +
    '<th>成色</th><th>卖家</th><th>发布时间</th><th>状态</th><th>操作</th>' +
    '</tr></thead><tbody>' + rows + '</tbody></table>';
}

/* ---------------------------------------------------------------- 视图切换 */

var views = ['market', 'favorites', 'mine', 'publish', 'logs'];

function switchView(name) {
  if ((name === 'favorites' || name === 'mine' || name === 'publish') && !state.me) {
    openAuth('login');
    showToast('请先登录');
    return;
  }
  if (name === 'logs' && !(state.me && state.me.role === 'admin')) {
    showToast('仅管理员可以查看操作日志');
    return;
  }
  views.forEach(function (v) {
    el('view-' + v).hidden = v !== name;
    el('view-' + v).classList.toggle('active', v === name);
  });
  Array.prototype.forEach.call(document.querySelectorAll('.nav-item'), function (btn) {
    btn.classList.toggle('active', btn.getAttribute('data-view') === name);
  });

  if (name === 'favorites') loadFavorites();
  if (name === 'mine') loadMine();
  if (name === 'logs') loadLogs();
  if (name === 'publish') preparePublishForm();
}

/* ---------------------------------------------------------------- 用户 */

function isAdmin() { return !!(state.me && state.me.role === 'admin'); }

function renderUser() {
  var box = el('userbox');
  if (state.me) {
    box.innerHTML = '<span class="hello">你好，' + escapeHtml(state.me.name) +
      (isAdmin() ? ' <span class="status">管理员</span>' : '') + '</span>' +
      '<button class="link" id="btnLogout">退出登录</button>';
    el('btnLogout').onclick = logout;
  } else {
    box.innerHTML = '<button class="btn ghost sm" id="btnLogin">登录</button>' +
      '<button class="btn sm" id="btnRegister">注册</button>';
    el('btnLogin').onclick = function () { openAuth('login'); };
    el('btnRegister').onclick = function () { openAuth('register'); };
  }
  // 操作日志入口仅管理员可见
  Array.prototype.forEach.call(document.querySelectorAll('.nav-item[data-view="logs"]'), function (btn) {
    btn.hidden = !isAdmin();
  });
}

function loadMe() {
  if (!state.token) { renderUser(); return Promise.resolve(); }
  return api('/api/me').then(function (data) {
    state.me = data.user;
    renderUser();
  }).catch(function () {
    state.token = '';
    state.me = null;
    localStorage.removeItem('xml_book_token');
    renderUser();
  });
}

function logout() {
  api('/api/logout', { method: 'POST' }).catch(function () {}).then(function () {
    state.token = '';
    state.me = null;
    localStorage.removeItem('xml_book_token');
    renderUser();
    showToast('已退出登录');
  });
}

/* ---------------------------------------------------------------- 登录 / 注册 */

function openAuth(tab) {
  el('authModal').hidden = false;
  setAuthTab(tab || 'login');
}

function closeAuth() { el('authModal').hidden = true; }

function setAuthTab(tab) {
  Array.prototype.forEach.call(document.querySelectorAll('#authModal .tab'), function (btn) {
    btn.classList.toggle('active', btn.getAttribute('data-tab') === tab);
  });
  el('loginForm').hidden = tab !== 'login';
  el('registerForm').hidden = tab !== 'register';
}

el('authClose').onclick = closeAuth;
el('authModal').addEventListener('click', function (e) {
  if (e.target === el('authModal')) closeAuth();
});
Array.prototype.forEach.call(document.querySelectorAll('#authModal .tab'), function (btn) {
  btn.onclick = function () { setAuthTab(btn.getAttribute('data-tab')); };
});

el('loginForm').addEventListener('submit', function (e) {
  e.preventDefault();
  api('/api/login', {
    method: 'POST',
    body: { username: el('lgUser').value.trim(), password: el('lgPwd').value }
  }).then(function (data) {
    state.token = data.token;
    state.me = data.user;
    localStorage.setItem('xml_book_token', data.token);
    renderUser();
    closeAuth();
    showToast('登录成功');
    refreshAll();
  }).catch(function (err) { showToast(err.message); });
});

el('registerForm').addEventListener('submit', function (e) {
  e.preventDefault();
  api('/api/register', {
    method: 'POST',
    body: {
      username: el('rgUser').value.trim(),
      name: el('rgName').value.trim(),
      contact: el('rgContact').value.trim(),
      password: el('rgPwd').value
    }
  }).then(function (data) {
    state.token = data.token;
    state.me = data.user;
    localStorage.setItem('xml_book_token', data.token);
    renderUser();
    closeAuth();
    showToast('注册成功，已自动登录');
    refreshAll();
  }).catch(function (err) { showToast(err.message); });
});

/* ---------------------------------------------------------------- 分类 */

function loadCategories() {
  return api('/api/categories').then(function (data) {
    var options = data.list.map(function (c) {
      return '<option value="' + c.name + '">' + c.name + '</option>';
    }).join('');

    el('fCategory').innerHTML = '<option value="">全部分类</option>' + options;
    el('pCategory').innerHTML = options || '<option value="">暂无分类</option>';
  });
}

/* ---------------------------------------------------------------- 图书大厅（XSLT） */

function loadXsl() {
  if (state.xsl) return Promise.resolve(state.xsl);
  return fetch('xsl/books.xsl').then(function (res) { return res.text(); }).then(function (text) {
    state.xsl = text;
    return text;
  });
}

// XSL 排序使用 XML 路径：id / seller 在 XML 中是属性，需映射为 @id / @seller
var SORT_XPATH = { id: '@id', seller: '@seller' };

function renderBooksXml(xmlText) {
  var searchField = el('fField').value;
  // 综合搜索不对应单一字段，排序默认按编号
  var field = searchField === 'all' ? 'id' : searchField;
  var sortPath = SORT_XPATH[field] || field;
  var type = field === 'price' ? 'number' : 'text';
  var order = el('fOrder').value;

  var dom = new DOMParser().parseFromString(xmlText, 'application/xml');
  if (dom.getElementsByTagName('parsererror').length) throw new Error('XML 解析失败');

  state.books = Array.prototype.map.call(dom.getElementsByTagName('book'), function (node) {
    var val = function (tag) {
      var n = node.getElementsByTagName(tag)[0];
      return n ? n.textContent : '';
    };
    return {
      id: node.getAttribute('id') || val('bookId'),
      seller: node.getAttribute('seller') || val('sellerName') || val('seller'),
      title: val('title'), author: val('author'), category: val('category'),
      price: val('price'), condition: val('condition'), publishDate: val('publishDate'),
      status: val('status'), contact: val('contact'), desc: val('desc') || val('description')
    };
  });

  function finish(wrap) {
    if (!state.books.length) {
      wrap.innerHTML = '<table class="book-table"><tbody>' +
        '<tr><td class="empty" colspan="10">没有符合条件的图书</td></tr></tbody></table>';
      state.rows = []; // 空提示行不计入分页，避免显示"共1条"
    } else {
      state.rows = Array.prototype.slice.call(wrap.querySelectorAll('tbody tr'));
    }
    // 收藏按钮显示当前状态
    var favs = getFavs();
    Array.prototype.forEach.call(wrap.querySelectorAll('[data-act="keep"]'), function (b) {
      var isFav = favs.indexOf(b.getAttribute('data-id')) >= 0;
      b.textContent = isFav ? '已收藏' : '收藏';
      b.classList.toggle('danger', isFav);
    });
    state.page = 1;
    applyPage();
  }

  // 部分浏览器/预览环境没有 XSLTProcessor，降级为 JS 渲染，保证表格可用
  if (typeof XSLTProcessor === 'undefined') {
    state.usingFallback = true;
    renderBooksFallback(field, order);
    finish(el('bookTable'));
    return Promise.resolve();
  }

  state.usingFallback = false;
  return loadXsl().then(function (template) {
    var xsl = template
      .replace('__SORT_SELECT__', sortPath)
      .replace('__SORT_TYPE__', type)
      .replace('__SORT_ORDER__', order);

    var sheet = new DOMParser().parseFromString(xsl, 'application/xml');
    var processor = new XSLTProcessor();
    processor.importStylesheet(sheet);
    var fragment = processor.transformToFragment(dom, document);

    var wrap = el('bookTable');
    wrap.innerHTML = '';
    wrap.appendChild(fragment);
    finish(wrap);
  }).catch(function (err) {
    // XSL 转换本身出错时也降级，避免整页空白
    state.usingFallback = true;
    renderBooksFallback(field, order);
    finish(el('bookTable'));
  });
}

function loadBooks() {
  var query = new URLSearchParams({
    category: el('fCategory').value,
    field: el('fField').value,
    mode: el('fMode').value,
    q: el('fKeyword').value.trim()
  });

  return api('/api/books?' + query.toString())
    .then(function (xml) { return renderBooksXml(xml); })
    .catch(function (err) { showToast(err.message); });
}

function applyPage() {
  var size = Number(el('fSize').value);
  var total = state.rows.length;
  var pageSize = size === 0 ? Math.max(total, 1) : size;
  var pages = Math.max(1, Math.ceil(total / pageSize));
  if (state.page > pages) state.page = pages;

  var start = (state.page - 1) * pageSize;
  state.rows.forEach(function (row, index) {
    row.style.display = (index >= start && index < start + pageSize) ? '' : 'none';
  });

  el('pageInfo').textContent = '共 ' + total + ' 条，第 ' + state.page + ' / ' + pages + ' 页';
  el('btnPrev').disabled = state.page <= 1;
  el('btnNext').disabled = state.page >= pages;
}

el('btnSearch').onclick = loadBooks;
el('fCategory').onchange = loadBooks;
el('fField').onchange = loadBooks;
el('fOrder').onchange = loadBooks;
el('fMode').onchange = function () { if (el('fKeyword').value.trim()) loadBooks(); };
el('fSize').onchange = function () { state.page = 1; applyPage(); };
el('fKeyword').addEventListener('keydown', function (e) { if (e.key === 'Enter') loadBooks(); });

el('btnReset').onclick = function () {
  el('fCategory').value = '';
  el('fField').value = 'all';
  el('fOrder').value = 'ascending';
  el('fSize').value = '10';
  el('fKeyword').value = '';
  el('fMode').value = 'fuzzy';
  loadBooks();
};

el('btnPrev').onclick = function () { state.page -= 1; applyPage(); };
el('btnNext').onclick = function () { state.page += 1; applyPage(); };

el('bookTable').addEventListener('click', function (e) {
  var btn = e.target.closest('button');
  if (!btn) return;
  var id = btn.getAttribute('data-id');
  if (btn.getAttribute('data-act') === 'view') { openDetail(id); return; }
  if (btn.getAttribute('data-act') === 'keep') { toggleFav(id); return; }
});

/* ---------------------------------------------------------------- 我的收藏 */

function getFavs() {
  try { return JSON.parse(localStorage.getItem('xml_book_favs') || '[]'); }
  catch (e) { return []; }
}

function setFavs(list) { localStorage.setItem('xml_book_favs', JSON.stringify(list)); }

function toggleFav(id) {
  var favs = getFavs();
  var at = favs.indexOf(id);
  if (at >= 0) { favs.splice(at, 1); showToast('已取消收藏'); }
  else { favs.push(id); showToast('已加入收藏'); }
  setFavs(favs);
  // 同步图书大厅按钮文字
  Array.prototype.forEach.call(document.querySelectorAll('#bookTable [data-act="keep"]'), function (b) {
    if (b.getAttribute('data-id') === id) b.textContent = favs.indexOf(id) >= 0 ? '已收藏' : '收藏';
  });
  if (!el('view-favorites').hidden) loadFavorites();
}

function loadFavorites() {
  var favs = getFavs();
  var wrap = el('favTable');
  if (!favs.length) {
    wrap.innerHTML = '<div class="empty">还没有收藏图书，去图书大厅点「收藏」吧</div>';
    return Promise.resolve();
  }
  wrap.innerHTML = '<div class="empty">加载中…</div>';
  // 收藏只存编号，图书详情从 /api/books 实时读取，保证改价/下架后展示最新数据
  return api('/api/books').then(function (xmlText) {
    var doc = new DOMParser().parseFromString(xmlText, 'application/xml');
    var all = Array.prototype.map.call(doc.getElementsByTagName('book'), function (node) {
      var val = function (tag) {
        var n = node.getElementsByTagName(tag)[0];
        return n ? n.textContent : '';
      };
      return {
        id: node.getAttribute('id') || val('bookId'),
        seller: node.getAttribute('seller') || val('sellerName') || val('seller'),
        title: val('title'), author: val('author'), category: val('category'),
        price: val('price'), condition: val('condition'), publishDate: val('publishDate'),
        status: val('status'), contact: val('contact'), desc: val('desc') || val('description')
      };
    });
    var map = {};
    all.forEach(function (b) { map[b.id] = b; });
    var list = favs.map(function (id) { return map[id]; }).filter(Boolean);

    // 清理已不存在的收藏编号
    var missing = favs.filter(function (id) { return !map[id]; });
    if (missing.length) setFavs(favs.filter(function (id) { return map[id]; }));

    if (!list.length) {
      wrap.innerHTML = '<div class="empty">收藏的图书已不存在，列表已自动清理</div>';
      return;
    }
    var rows = list.map(function (b) {
      var id = escapeHtml(b.id);
      return '<tr>' +
        '<td class="mono">' + id + '</td>' +
        '<td>' + escapeHtml(b.title) + '</td>' +
        '<td>' + escapeHtml(b.author) + '</td>' +
        '<td>' + escapeHtml(b.category) + '</td>' +
        '<td class="price">' + Number(b.price || 0).toFixed(2) + '</td>' +
        '<td>' + escapeHtml(b.seller) + '</td>' +
        '<td><span class="status">' + escapeHtml(b.status) + '</span></td>' +
        '<td class="ops">' +
        '<button type="button" class="link" data-fav-view="' + id + '">查看</button>' +
        '<button type="button" class="link danger" data-fav-del="' + id + '">取消收藏</button>' +
        '</td></tr>';
    }).join('');
    wrap.innerHTML = '<table class="book-table"><thead><tr>' +
      '<th>编号</th><th>书名</th><th>作者</th><th>分类</th><th>价格（元）</th>' +
      '<th>卖家</th><th>状态</th><th>操作</th>' +
      '</tr></thead><tbody>' + rows + '</tbody></table>';

    Array.prototype.forEach.call(wrap.querySelectorAll('[data-fav-view]'), function (btn) {
      btn.onclick = function () { openDetail(btn.getAttribute('data-fav-view')); };
    });
    Array.prototype.forEach.call(wrap.querySelectorAll('[data-fav-del]'), function (btn) {
      btn.onclick = function () { toggleFav(btn.getAttribute('data-fav-del')); };
    });
  }).catch(function (err) {
    wrap.innerHTML = '<div class="empty">加载失败：' + escapeHtml(err.message) + '</div>';
  });
}

/* ---------------------------------------------------------------- 图书详情 */

function openDetail(id) {
  var book = state.books.filter(function (b) { return b.id === id; })[0];
  if (!book) return;
  el('detailTitle').textContent = book.title;
  el('detailBody').innerHTML = [
    ['编号', book.id], ['作者', book.author], ['分类', book.category],
    ['价格', '￥' + Number(book.price).toFixed(2)], ['成色', book.condition],
    ['卖家', book.seller], ['发布时间', book.publishDate], ['状态', book.status],
    ['联系方式', book.contact || '未填写'], ['描述', book.desc || '暂无']
  ].map(function (row) { return '<div><b>' + row[0] + '</b>' + row[1] + '</div>'; }).join('');
  el('detailModal').hidden = false;
}

el('detailClose').onclick = function () { el('detailModal').hidden = true; };
el('detailModal').addEventListener('click', function (e) {
  if (e.target === el('detailModal')) el('detailModal').hidden = true;
});

/* ---------------------------------------------------------------- 我的发布 */

function renderMine() {
  var wrap = el('mineTable');
  if (!state.myBooks.length) {
    wrap.innerHTML = '<div class="empty">你还没有发布图书，去「发布图书」添加一本吧</div>';
    return;
  }

  var rows = state.myBooks.map(function (b) {
    return '<tr>' +
      '<td class="mono">' + b.id + '</td>' +
      '<td>' + b.title + '</td>' +
      '<td>' + b.category + '</td>' +
      '<td class="price">' + Number(b.price).toFixed(2) + '</td>' +
      '<td>' + b.condition + '</td>' +
      '<td>' + b.status + '</td>' +
      '<td class="ops">' +
      '<button class="link" data-edit="' + b.id + '">编辑</button>' +
      '<button class="link danger" data-del="' + b.id + '">删除</button>' +
      '</td></tr>';
  }).join('');

  wrap.innerHTML = '<table class="book-table"><thead><tr>' +
    '<th>编号</th><th>书名</th><th>分类</th><th>价格（元）</th><th>成色</th><th>状态</th><th>操作</th>' +
    '</tr></thead><tbody>' + rows + '</tbody></table>';
}

function loadMine() {
  if (!state.me) return Promise.resolve();
  return api('/api/mybooks').then(function (data) {
    state.myBooks = data.list;
    renderMine();
  }).catch(function (err) { showToast(err.message); });
}

el('mineTable').addEventListener('click', function (e) {
  var btn = e.target.closest('button');
  if (!btn) return;
  var editId = btn.getAttribute('data-edit');
  var delId = btn.getAttribute('data-del');

  if (editId) startEdit(editId);

  if (delId) {
    if (!window.confirm('确定删除这条图书发布吗？')) return;
    api('/api/books/' + delId, { method: 'DELETE' }).then(function () {
      showToast('已删除');
      loadMine();
      loadBooks();
    }).catch(function (err) { showToast(err.message); });
  }
});

/* ---------------------------------------------------------------- 发布 / 修改 */

function resetPublishForm() {
  state.editId = '';
  el('publishTitle').textContent = '✨ 发布图书';
  el('btnSubmit').textContent = '提交';
  el('btnCancelEdit').hidden = true;
  ['pTitle', 'pAuthor', 'pPrice', 'pContact', 'pDesc'].forEach(function (id) { el(id).value = ''; });
  el('pCondition').value = '八成新';
  el('pStatus').value = '在售';
}

function preparePublishForm() {
  if (!state.editId) resetPublishForm();
  if (!el('pCategory').options.length) loadCategories();
}

function startEdit(id) {
  var book = state.myBooks.filter(function (b) { return b.id === id; })[0];
  if (!book) return;

  state.editId = id;
  el('publishTitle').textContent = '✏️ 修改图书（' + id + '）';
  el('btnSubmit').textContent = '保存修改';
  el('btnCancelEdit').hidden = false;

  el('pTitle').value = book.title;
  el('pAuthor').value = book.author;
  el('pCategory').value = book.category;
  el('pPrice').value = Number(book.price).toFixed(2);
  el('pCondition').value = book.condition;
  el('pContact').value = book.contact;
  el('pStatus').value = book.status;
  el('pDesc').value = book.desc;

  switchView('publish');
  el('publishTitle').textContent = '✏️ 修改图书（' + id + '）';
  el('btnSubmit').textContent = '保存修改';
  el('btnCancelEdit').hidden = false;
}

el('btnCancelEdit').onclick = function () {
  resetPublishForm();
  switchView('mine');
};

el('btnSubmit').onclick = function () {
  if (!state.me) { openAuth('login'); return; }

  var payload = {
    title: el('pTitle').value.trim(),
    author: el('pAuthor').value.trim(),
    category: el('pCategory').value,
    price: el('pPrice').value,
    condition: el('pCondition').value,
    contact: el('pContact').value.trim(),
    status: el('pStatus').value,
    desc: el('pDesc').value.trim()
  };

  var xml = buildBookXml(payload);
  var request = state.editId
    ? api('/api/books/' + state.editId, { method: 'PUT', xml: xml })
    : api('/api/books', { method: 'POST', xml: xml });

  request.then(function () {
    showToast(state.editId ? '修改成功' : '发布成功');
    resetPublishForm();
    switchView('mine');
    loadBooks();
  }).catch(function (err) { showToast(err.message); });
};

/* ---------------------------------------------------------------- 操作日志 */

function loadLogs() {
  var query = new URLSearchParams({
    user: el('lUser').value.trim(),
    action: el('lAction').value.trim(),
    keyword: el('lKeyword').value.trim()
  });

  api('/api/logs?' + query.toString()).then(function (data) {
    var wrap = el('logTable');
    if (!data.list.length) {
      wrap.innerHTML = '<div class="empty">没有符合条件的日志</div>';
      return;
    }
    var rows = data.list.map(function (log) {
      return '<tr>' +
        '<td>' + log.time + '</td>' +
        '<td>' + log.user + '</td>' +
        '<td>' + log.action + '</td>' +
        '<td>' + log.detail + '</td>' +
        '<td class="mono">' + log.ip + '</td>' +
        '</tr>';
    }).join('');

    wrap.innerHTML = '<table class="data-table"><thead><tr>' +
      '<th>时间</th><th>用户</th><th>操作</th><th>详情</th><th>IP</th>' +
      '</tr></thead><tbody>' + rows + '</tbody></table>';
  }).catch(function (err) { showToast(err.message); });
}

el('btnLogSearch').onclick = loadLogs;
el('btnLogReset').onclick = function () {
  el('lUser').value = '';
  el('lAction').value = '';
  el('lKeyword').value = '';
  loadLogs();
};
el('lKeyword').addEventListener('keydown', function (e) { if (e.key === 'Enter') loadLogs(); });

/* ---------------------------------------------------------------- 导航 */

Array.prototype.forEach.call(document.querySelectorAll('.nav-item'), function (btn) {
  btn.onclick = function () { switchView(btn.getAttribute('data-view')); };
});

function refreshAll() {
  loadBooks();
  if (state.me) loadMine();
  if (!el('view-logs').hidden) loadLogs();
}

/* ---------------------------------------------------------------- 启动 */

// 未登录一律跳登录页，登录后才加载数据
loadMe().then(function () {
  if (!state.me) { location.replace('login.html'); return; }
  renderUser();
  return loadCategories().then(function () { return loadBooks(); });
}).catch(function (err) {
  showToast('加载失败：' + err.message);
});
