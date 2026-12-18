'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const url = require('url');
const { DOMParser } = require('@xmldom/xmldom');

const config = require('./server/config');
const userService = require('./server/services/userService');
const bookService = require('./server/services/bookService');
const categoryService = require('./server/services/categoryService');
const logService = require('./server/services/logService');
const session = require('./server/services/session');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.xsl': 'application/xml; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon'
};

function sendJson(res, code, obj) {
  const body = Buffer.from(JSON.stringify(obj), 'utf8');
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(body);
}

function sendXml(res, xml, code) {
  res.writeHead(code || 200, { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(Buffer.from(String(xml), 'utf8'));
}

// 请求体兼容两种格式：application/json 与 application/xml
function readBody(req) {
  return new Promise(function (resolve) {
    let data = '';
    req.on('data', function (chunk) { data += chunk; });
    req.on('end', function () {
      if (!data) { resolve({}); return; }
      const type = String(req.headers['content-type'] || '').toLowerCase();
      if (type.indexOf('xml') >= 0) {
        try {
          const doc = new DOMParser().parseFromString(data, 'text/xml');
          const root = doc.documentElement;
          if (!root || root.nodeName !== 'book') { resolve(null); return; }
          const obj = {};
          Array.prototype.forEach.call(root.childNodes, function (n) {
            if (n.nodeType === 1) obj[n.nodeName] = String(n.textContent || '').trim();
          });
          if (root.getAttribute('id')) obj.id = root.getAttribute('id');
          if (root.getAttribute('seller')) obj.seller = root.getAttribute('seller');
          resolve(obj);
        } catch (e) { resolve(null); }
        return;
      }
      try { resolve(JSON.parse(data)); } catch (e) { resolve(null); }
    });
  });
}

function clientIp(req) {
  const forwarded = (req.headers['x-forwarded-for'] || '').split(',')[0].trim();
  return forwarded || (req.socket.remoteAddress || '').replace(/^::ffff:/, '');
}

function tokenOf(req) {
  const auth = String(req.headers.authorization || '');
  return auth.replace(/^Bearer\s+/i, '').trim() || String(req.headers['x-token'] || '');
}

function currentUser(req) {
  const token = tokenOf(req);
  return token ? session.get(token) : null;
}

function serveStatic(req, res, pathname) {
  let rel = pathname === '/' ? '/main.html' : pathname;
  const file = path.join(config.UI_DIR, path.normalize(rel).replace(/^(\.\.[/\\])+/, ''));
  if (!file.startsWith(config.UI_DIR)) { sendJson(res, 403, { ok: false, msg: '禁止访问' }); return; }
  fs.readFile(file, function (err, buf) {
    if (err) { sendJson(res, 404, { ok: false, msg: '页面不存在' }); return; }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream' });
    res.end(buf);
  });
}

async function handle(req, res) {
  const parsed = url.parse(req.url, true);
  const pathname = decodeURIComponent(parsed.pathname);
  const query = parsed.query || {};
  const method = req.method || 'GET';

  if (!pathname.startsWith('/api/')) { serveStatic(req, res, pathname); return; }

  const user = currentUser(req);

  // 账号信息
  if (pathname === '/api/me' && method === 'GET') {
    if (!user) { sendJson(res, 401, { ok: false, msg: '未登录' }); return; }
    sendJson(res, 200, { ok: true, user: user });
    return;
  }

  if (pathname === '/api/register' && method === 'POST') {
    const body = await readBody(req);
    if (!body) { sendJson(res, 400, { ok: false, msg: '请求格式有误' }); return; }
    const result = userService.register(body);
    if (!result.ok) { sendJson(res, 400, result); return; }
    logService.add(result.user.username, '注册', '新用户注册：' + result.user.name, clientIp(req));
    const token = session.create(result.user);
    sendJson(res, 200, { ok: true, token: token, user: result.user });
    return;
  }

  if (pathname === '/api/login' && method === 'POST') {
    const body = await readBody(req);
    if (!body) { sendJson(res, 400, { ok: false, msg: '请求格式有误' }); return; }
    const result = userService.login(body.username, body.password);
    if (!result.ok) {
      logService.add(String(body.username || '未知'), '登录失败', '用户名或密码错误', clientIp(req));
      sendJson(res, 401, result);
      return;
    }
    const token = session.create(result.user);
    logService.add(result.user.username, '登录', '用户登录成功', clientIp(req));
    sendJson(res, 200, { ok: true, token: token, user: result.user });
    return;
  }

  // 除登录 / 注册外，所有接口都必须携带有效令牌，未登录一律拒绝
  if (!user) { sendJson(res, 401, { ok: false, msg: '请先登录' }); return; }

  if (pathname === '/api/logout' && method === 'POST') {
    if (user) {
      logService.add(user.username, '退出登录', '用户主动退出', clientIp(req));
      session.remove(tokenOf(req));
    }
    sendJson(res, 200, { ok: true });
    return;
  }

  if (pathname === '/api/books' && method === 'GET') {
    const list = bookService.filter({
      category: query.category || '',
      field: query.field || 'title',
      mode: query.mode || 'fuzzy',
      q: query.q || ''
    });
    if (String(query.q || '').trim()) {
      logService.add(user ? user.username : '访客', '检索',
        '字段：' + (query.field || 'title') + '，方式：' + (query.mode === 'exact' ? '精确' : '模糊') +
        '，关键词：' + query.q, clientIp(req));
    }
    sendXml(res, bookService.toXml(list));
    return;
  }

  if (pathname === '/api/categories' && method === 'GET') {
    sendJson(res, 200, { ok: true, list: categoryService.list() });
    return;
  }

  if (pathname === '/api/categories' && method === 'POST') {
    if (user.role !== 'admin') { sendJson(res, 403, { ok: false, msg: '仅管理员可以新增分类' }); return; }
    const body = await readBody(req);
    const result = categoryService.add(body && body.name);
    if (result.ok) logService.add(user.username, '新增分类', '新增分类：' + result.category.name, clientIp(req));
    sendJson(res, result.ok ? 200 : 400, result);
    return;
  }

  const categoryIdMatch = pathname.match(/^\/api\/categories\/([^/]+)$/);
  if (categoryIdMatch && method === 'DELETE') {
    if (user.role !== 'admin') { sendJson(res, 403, { ok: false, msg: '仅管理员可以删除分类' }); return; }
    const result = categoryService.remove(categoryIdMatch[1]);
    if (result.ok) logService.add(user.username, '删除分类', '删除分类：' + result.name, clientIp(req));
    sendJson(res, result.ok ? 200 : 400, result);
    return;
  }

  // 我的发布
  if (pathname === '/api/mybooks' && method === 'GET') {
    if (!user) { sendJson(res, 401, { ok: false, msg: '请先登录' }); return; }
    sendJson(res, 200, { ok: true, list: bookService.bySeller(user.name) });
    return;
  }

  // 发布 / 修改 / 删除
  if (pathname === '/api/books' && method === 'POST') {
    if (!user) { sendJson(res, 401, { ok: false, msg: '请先登录' }); return; }
    const body = await readBody(req);
    const result = bookService.create(body || {}, user);
    if (result.ok) {
      logService.add(user.username, '发布', '发布图书：' + result.book.title + '（' + result.book.id + '）', clientIp(req));
    }
    sendJson(res, result.ok ? 200 : 400, result);
    return;
  }

  const bookIdMatch = pathname.match(/^\/api\/books\/([^/]+)$/);
  if (bookIdMatch) {
    if (!user) { sendJson(res, 401, { ok: false, msg: '请先登录' }); return; }
    const id = bookIdMatch[1];

    if (method === 'PUT') {
      const body = await readBody(req);
      const result = bookService.update(id, body || {}, user);
      if (result.ok) logService.add(user.username, '修改', '修改图书：' + result.book.title + '（' + id + '）', clientIp(req));
      sendJson(res, result.ok ? 200 : 400, result);
      return;
    }

    if (method === 'DELETE') {
      const result = bookService.remove(id, user);
      if (result.ok) logService.add(user.username, '删除', '删除图书（' + id + '）', clientIp(req));
      sendJson(res, result.ok ? 200 : 400, result);
      return;
    }
  }

  if (pathname === '/api/logs' && method === 'GET') {
    if (user.role !== 'admin') { sendJson(res, 403, { ok: false, msg: '仅管理员可以查看操作日志' }); return; }
    sendJson(res, 200, {
      ok: true,
      list: logService.list({ user: query.user || '', action: query.action || '', keyword: query.keyword || '' })
    });
    return;
  }

  // 日志 XML 视图：供 logs.xsl 通过 XSLTProcessor 格式化输出
  if (pathname === '/api/logs/xml' && method === 'GET') {
    if (user.role !== 'admin') { sendXml(res, '<?xml version="1.0" encoding="UTF-8"?><error>仅管理员可以查看操作日志</error>', 403); return; }
    sendXml(res, logService.toXml({
      user: query.user || '', action: query.action || '', keyword: query.keyword || ''
    }));
    return;
  }

  sendJson(res, 404, { ok: false, msg: '接口不存在' });
}

const server = http.createServer(function (req, res) {
  handle(req, res).catch(function (err) {
    console.error(err);
    sendJson(res, 500, { ok: false, msg: '服务器内部错误' });
  });
});

server.listen(config.PORT, function () {
  var line = '==========================================';
  console.log('');
  console.log(line);
  console.log('  校园二手图书交易平台 已启动');
  console.log('  访问地址： http://127.0.0.1:' + config.PORT);
  console.log('  数据存储： XML 文件（data 目录）');
  console.log('  测试账号： admin / admin123 、lisi / 123456');
  console.log(line);
  console.log('');
});
