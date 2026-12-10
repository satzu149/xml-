'use strict';
const fs = require('fs');
const crypto = require('crypto');
const { DOMParser, XMLSerializer } = require('@xmldom/xmldom');
const store = require('./store');
const config = require('../config');

function load() {
  const xml = fs.readFileSync(config.FILES.users, 'utf8');
  return new DOMParser().parseFromString(xml, 'text/xml');
}

function save(doc) {
  fs.writeFileSync(config.FILES.users, new XMLSerializer().serializeToString(doc), 'utf8');
}

function sha256(text) {
  return crypto.createHash('sha256').update(text, 'utf8').digest('hex');
}

// 随机盐 + SHA-256：写入 XML 的形式为 "盐:散列值"
function hashPassword(password) {
  const salt = crypto.randomBytes(8).toString('hex');
  return salt + ':' + sha256(salt + password);
}

function checkPassword(password, stored) {
  const parts = String(stored || '').split(':');
  if (parts.length !== 2) return false;
  return sha256(parts[0] + password) === parts[1];
}

function text(node, name) {
  const n = store.select1(name, node);
  return n ? String(n.textContent || '').trim() : '';
}

function toObj(node) {
  return {
    id: node.getAttribute('id') || '',
    username: text(node, 'username'),
    name: text(node, 'name'),
    contact: text(node, 'contact'),
    role: text(node, 'role'),
    regTime: text(node, 'regTime')
  };
}

function find(username) {
  const doc = load();
  const node = store.select1('//user[username=' + store.literal(username) + ']', doc);
  return node ? { node: node, doc: doc } : null;
}

function getById(id) {
  const doc = load();
  const node = store.select1('//user[@id=' + store.literal(id) + ']', doc);
  return node ? toObj(node) : null;
}

// 注册：校验用户名、密码，写入 users.xml
function register(data) {
  const username = String(data.username || '').trim();
  const password = String(data.password || '');
  const name = String(data.name || '').trim();

  if (!/^[A-Za-z0-9_\u4e00-\u9fa5]{3,20}$/.test(username)) {
    return { ok: false, msg: '用户名需为 3-20 位中文、字母、数字或下划线' };
  }
  if (password.length < 6) {
    return { ok: false, msg: '密码不少于 6 位' };
  }
  if (!name) {
    return { ok: false, msg: '请填写昵称 / 姓名' };
  }
  if (find(username)) {
    return { ok: false, msg: '该用户名已被注册' };
  }

  const doc = load();
  const root = doc.documentElement;
  const ids = store.select('//user/@id', doc).map(function (a) {
    return Number(String(a.value).replace(/^U/, '')) || 0;
  });
  const id = 'U' + (Math.max.apply(null, ids.concat([0])) + 1);

  const user = doc.createElement('user');
  user.setAttribute('id', id);

  [
    ['username', username],
    ['password', hashPassword(password)],
    ['name', name],
    ['contact', String(data.contact || '').trim()],
    ['role', 'user'],
    ['regTime', now()]
  ].forEach(function (pair) {
    const el = doc.createElement(pair[0]);
    el.appendChild(doc.createTextNode(pair[1]));
    user.appendChild(el);
  });

  root.appendChild(user);
  save(doc);
  return { ok: true, user: toObj(user) };
}

// 登录：按用户名取出记录，校验散列值
function login(username, password) {
  const found = find(String(username || '').trim());
  if (!found) return { ok: false, msg: '用户名或密码错误' };
  const stored = text(found.node, 'password');
  if (!checkPassword(String(password || ''), stored)) {
    return { ok: false, msg: '用户名或密码错误' };
  }
  return { ok: true, user: toObj(found.node) };
}

function now() {
  const d = new Date();
  const p = function (n) { return String(n).padStart(2, '0'); };
  return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + ' ' +
    p(d.getHours()) + ':' + p(d.getMinutes()) + ':' + p(d.getSeconds());
}

module.exports = {
  register: register,
  login: login,
  getById: getById,
  hashPassword: hashPassword
};
