'use strict';
const fs = require('fs');
const { DOMParser, XMLSerializer } = require('@xmldom/xmldom');
const xpath = require('xpath');
const config = require('../config');

const MAX = 300; // 只保留最近 300 条，避免文件无限增长

function load() {
  return new DOMParser().parseFromString(fs.readFileSync(config.FILES.logs, 'utf8'), 'text/xml');
}

// 序列化前移除纯空白文本节点：否则每次 load→save 都会叠加换行，导致文件无限膨胀
function stripWhitespace(node) {
  const children = Array.prototype.slice.call(node.childNodes || []);
  children.forEach(function (child) {
    if (child.nodeType === 3 && !String(child.nodeValue || '').trim()) {
      node.removeChild(child);
    } else if (child.nodeType === 1) {
      stripWhitespace(child);
    }
  });
}

function save(doc) {
  stripWhitespace(doc);
  // XMLSerializer 自带 XML 声明，去掉后统一格式化，避免重复声明导致 XML 解析失败
  const xml = new XMLSerializer().serializeToString(doc).replace(/^<\?xml[^>]*\?>\s*/, '');
  const pretty = '<?xml version="1.0" encoding="UTF-8"?>\n' +
    xml.replace(/<logs>/, '<logs>\n')
       .replace(/<log /g, '  <log ')
       .replace(/<\/log>/g, '</log>\n')
       .replace(/<\/logs>/g, '</logs>\n');
  fs.writeFileSync(config.FILES.logs, pretty, 'utf8');
}

function text(node, name) {
  const n = xpath.select1(name, node);
  return n ? String(n.textContent || '').trim() : '';
}

function toObj(node) {
  return {
    id: node.getAttribute('id') || '',
    time: text(node, 'time'),
    user: text(node, 'user'),
    action: text(node, 'action'),
    detail: text(node, 'detail'),
    ip: text(node, 'ip')
  };
}

function literal(value) {
  const s = String(value);
  if (!/['"]/.test(s)) return "'" + s + "'";
  if (s.indexOf('"') < 0) return '"' + s + '"';
  const parts = s.split("'").map(function (p) { return "'" + p + "'"; });
  return 'concat(' + parts.join(', "\'", ') + ')';
}

function now() {
  const d = new Date();
  const p = function (n) { return String(n).padStart(2, '0'); };
  return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + ' ' +
    p(d.getHours()) + ':' + p(d.getMinutes()) + ':' + p(d.getSeconds());
}

// 记录一次关键操作
function add(user, action, detail, ip) {
  const doc = load();
  const root = doc.documentElement;
  const ids = xpath.select('//log/@id', doc).map(function (a) {
    return Number(String(a.value).replace(/^L/, '')) || 0;
  });
  const node = doc.createElement('log');
  node.setAttribute('id', 'L' + String(Math.max.apply(null, ids.concat([0])) + 1).padStart(4, '0'));

  [['time', now()], ['user', user], ['action', action], ['detail', detail || ''], ['ip', ip || '']]
    .forEach(function (pair) {
      const el = doc.createElement(pair[0]);
      el.appendChild(doc.createTextNode(String(pair[1])));
      node.appendChild(el);
    });

  root.appendChild(node);

  const all = xpath.select('//log', doc);
  if (all.length > MAX) {
    for (let i = 0; i < all.length - MAX; i += 1) {
      all[i].parentNode.removeChild(all[i]);
    }
  }

  save(doc);
  return toObj(node);
}

// 按用户 / 操作 / 详情关键词检索（XPath contains）
function list(params) {
  params = params || {};
  const doc = load();
  const conds = [];
  if (String(params.user || '').trim()) conds.push('contains(user, ' + literal(String(params.user).trim()) + ')');
  if (String(params.action || '').trim()) conds.push('contains(action, ' + literal(String(params.action).trim()) + ')');
  if (String(params.keyword || '').trim()) conds.push('contains(detail, ' + literal(String(params.keyword).trim()) + ')');

  const expr = '//log' + (conds.length ? '[' + conds.join(' and ') + ']' : '');
  return xpath.select(expr, doc).map(toObj).reverse();
}

function escapeXml(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&apos;');
}

// 序列化成 XML 片段，供 XSL 模板格式化输出
function toXml(params) {
  const rows = list(params).map(function (log) {
    return [
      '  <log id="' + escapeXml(log.id) + '">',
      '    <time>' + escapeXml(log.time) + '</time>',
      '    <user>' + escapeXml(log.user) + '</user>',
      '    <action>' + escapeXml(log.action) + '</action>',
      '    <detail>' + escapeXml(log.detail) + '</detail>',
      '    <ip>' + escapeXml(log.ip) + '</ip>',
      '  </log>'
    ].join('\n');
  });
  return '<?xml version="1.0" encoding="UTF-8"?>\n<logs>\n' + rows.join('\n') + '\n</logs>';
}

module.exports = { add: add, list: list, toXml: toXml };
