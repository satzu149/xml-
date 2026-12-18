'use strict';
const store = require('./store');
const config = require('../config');

function load() {
  return store.load(config.FILES.categories);
}

function save(doc) {
  store.save(doc, config.FILES.categories);
}

function toObj(node) {
  const name = store.select1('name', node);
  return { id: node.getAttribute('id') || '', name: name ? String(name.textContent || '').trim() : '' };
}

function list() {
  return store.select('//category', load()).map(toObj);
}

function add(name) {
  name = String(name || '').trim();
  if (!name) return { ok: false, msg: '分类名称不能为空' };

  const doc = load();
  if (store.select1('//category[name=' + store.literal(name) + ']', doc)) {
    return { ok: false, msg: '该分类已存在' };
  }
  const ids = store.select('//category/@id', doc).map(function (a) {
    return Number(String(a.value).replace(/^C/, '')) || 0;
  });
  const id = 'C' + String(Math.max.apply(null, ids.concat([0])) + 1).padStart(2, '0');

  const node = doc.createElement('category');
  node.setAttribute('id', id);
  const child = doc.createElement('name');
  child.appendChild(doc.createTextNode(name));
  node.appendChild(child);
  doc.documentElement.appendChild(node);
  save(doc);
  return { ok: true, category: toObj(node) };
}

function remove(id) {
  const doc = load();
  const node = store.select1('//category[@id=' + store.literal(id) + ']', doc);
  if (!node) return { ok: false, msg: '分类不存在' };
  const nameEl = store.select1('name', node);
  const name = nameEl ? String(nameEl.textContent || '').trim() : '';
  node.parentNode.removeChild(node);
  save(doc);
  return { ok: true, name: name };
}

module.exports = { list: list, add: add, remove: remove };
