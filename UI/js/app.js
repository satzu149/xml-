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

/* ---------------------------------------------------------------- 视图切换 */

var views = ['market', 'mine', 'publish', 'logs'];

function switchView(name) {
  if ((name === 'mine' || name === 'publish') && !state.me) {
    openAuth('login');
    showToast('请先登录');
    return;
  }
  views.forEach(function (v) {
    el('view-' + v).hidden = v !== name;
    el('view-' + v).classList.toggle('active', v === name);
  });
  Array.prototype.forEach.call(document.querySelectorAll('.nav-item'), function (btn) {
    btn.classList.toggle('active', btn.getAttribute('data-view') === name);
  });

  if (name === 'mine') loadMine();
  if (name === 'logs') loadLogs();
  if (name === 'publish') preparePublishForm();
}

/* ---------------------------------------------------------------- 用户 */

function renderUser() {
  var box = el('userbox');
  if (state.me) {
    box.innerHTML = '<span class="hello">你好，' + state.me.name + '</span>' +
      '<button class="link" id="btnLogout">退出登录</button>';
    el('btnLogout').onclick = logout;
  } else {
    box.innerHTML = '<button class="btn ghost sm" id="btnLogin">登录</button>' +
      '<button class="btn sm" id="btnRegister">注册</button>';
    el('btnLogin').onclick = function () { openAuth('login'); };
    el('btnRegister').onclick = function () { openAuth('register'); };
  }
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

function renderBooksXml(xmlText) {
  var field = el('fField').value;
  var type = field === 'price' ? 'number' : 'text';

  return loadXsl().then(function (template) {
    var xsl = template
      .replace('__SORT_SELECT__', field)
      .replace('__SORT_TYPE__', type)
      .replace('__SORT_ORDER__', el('fOrder').value);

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

    var sheet = new DOMParser().parseFromString(xsl, 'application/xml');
    var processor = new XSLTProcessor();
    processor.importStylesheet(sheet);
    var fragment = processor.transformToFragment(dom, document);

    var wrap = el('bookTable');
    wrap.innerHTML = '';
    wrap.appendChild(fragment);
    if (!state.books.length) {
      wrap.innerHTML = '<table class="book-table"><tbody>' +
        '<tr><td class="empty" colspan="10">没有符合条件的图书</td></tr></tbody></table>';
    }
    state.rows = Array.prototype.slice.call(wrap.querySelectorAll('tbody tr'));
    state.page = 1;
    applyPage();
  });
}

function loadBooks() {
  var query = new URLSearchParams({
    category: el('fCategory').value,
    field: el('fField').value === 'publishDate' ? 'publishDate' : el('fField').value,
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
  el('fField').value = 'price';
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
  var favs = JSON.parse(localStorage.getItem('xml_book_favs') || '[]');
  if (favs.indexOf(id) < 0) { favs.push(id); showToast('已加入收藏'); }
  else { favs = favs.filter(function (x) { return x !== id; }); showToast('已取消收藏'); }
  localStorage.setItem('xml_book_favs', JSON.stringify(favs));
});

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
