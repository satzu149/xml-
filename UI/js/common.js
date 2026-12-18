'use strict';

var TOKEN_KEY = 'xml_book_token';

var NAV = [
  ['index.html', '首页', 'home'],
  ['main.html', '图书大厅', 'market'],
  ['mine.html', '我的发布', 'mine'],
  ['publish.html', '发布图书', 'publish'],
  ['book-detail.html', '图书详情', 'detail'],
  ['categories.html', '分类管理', 'categories'],
  ['logs.html', '操作日志', 'logs']
];

function getToken() { return localStorage.getItem(TOKEN_KEY) || ''; }
function setToken(t) { t ? localStorage.setItem(TOKEN_KEY, t) : localStorage.removeItem(TOKEN_KEY); }

function escapeHtml(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function toast(text) {
  var box = document.getElementById('toast');
  if (!box) {
    box = document.createElement('div');
    box.id = 'toast';
    box.className = 'toast';
    document.body.appendChild(box);
  }
  box.textContent = text;
  box.hidden = false;
  clearTimeout(window.__toastTimer);
  window.__toastTimer = setTimeout(function () { box.hidden = true; }, 2400);
}

// 统一 AJAX 入口：JSON 与 XML 两种请求体都支持
function api(path, options) {
  options = options || {};
  var isXml = !!options.xml;
  var headers = { 'Content-Type': isXml ? 'application/xml; charset=utf-8' : 'application/json' };
  var token = getToken();
  if (token) headers.Authorization = 'Bearer ' + token;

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

function isAdmin(me) { return !!(me && me.role === 'admin'); }

function renderTop(active, me) {
  var box = document.getElementById('top');
  if (!box) return;
  // 操作日志仅管理员可见；分类管理所有人可浏览，但增删操作在页面内按角色控制
  var links = NAV.filter(function (n) { return n[2] !== 'logs' || isAdmin(me); }).map(function (n) {
    return '<a class="nav-item' + (n[2] === active ? ' active' : '') + '" href="' + n[0] + '">' + n[1] + '</a>';
  }).join('');
  var user = me
    ? '<span class="hello">你好，' + escapeHtml(me.name) + (isAdmin(me) ? ' <span class="status">管理员</span>' : '') + '</span><a href="#" id="lnkLogout">退出登录</a>'
    : '<a href="login.html">登录</a> / <a href="register.html">注册</a>';
  box.innerHTML = '<header class="topbar">' +
    '<div class="brand"><a href="index.html">校园二手图书交易平台</a></div>' +
    '<nav class="nav">' + links + '</nav>' +
    '<div class="userbox">' + user + '</div></header>';
  var out = document.getElementById('lnkLogout');
  if (out) out.onclick = function (e) {
    e.preventDefault();
    api('/api/logout', { method: 'POST' }).catch(function () {}).then(function () {
      setToken('');
      location.href = 'index.html';
    });
  };
}

// 页面统一初始化：未登录一律跳登录页；已登录才渲染导航与业务数据
function initPage(active, ready) {
  var token = getToken();
  var pending = token ? api('/api/me').catch(function () { setToken(''); return null; }) : Promise.resolve(null);
  return pending.then(function (data) {
    var me = data && data.user ? data.user : null;
    if (!me) { location.replace('login.html'); return null; }
    renderTop(active, me);
    return ready ? ready(me) : null;
  });
}

// 前端把表单数据封装成 XML 数据格式（课程要求）
function escapeXml(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&apos;');
}

function buildBookXml(fields) {
  var keys = ['title', 'author', 'category', 'price', 'condition', 'contact', 'status', 'desc'];
  return '<?xml version="1.0" encoding="UTF-8"?>\n' +
    '<book>\n' + keys.map(function (k) {
      return '  <' + k + '>' + escapeXml(fields[k]) + '</' + k + '>';
    }).join('\n') + '\n</book>';
}
