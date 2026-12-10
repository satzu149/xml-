'use strict';

// 数据访问层：统一封装 XML 文档的加载、序列化与 XPath 查询
const fs = require('fs');
const { DOMParser, XMLSerializer } = require('@xmldom/xmldom');
const xpath = require('xpath');

function load(file) {
  return new DOMParser().parseFromString(fs.readFileSync(file, 'utf8'), 'text/xml');
}

function save(doc, file) {
  fs.writeFileSync(file, new XMLSerializer().serializeToString(doc), 'utf8');
}

// XPath 字符串字面量：统一处理单双引号，防止查询条件被注入
function literal(value) {
  const s = String(value);
  if (!/['"]/.test(s)) return "'" + s + "'";
  if (s.indexOf('"') < 0) return '"' + s + '"';
  const parts = s.split("'").map(function (p) { return "'" + p + "'"; });
  return 'concat(' + parts.join(', "\'", ') + ')';
}

function select(expr, node) { return xpath.select(expr, node); }
function select1(expr, node) { return xpath.select1(expr, node); }

module.exports = { load: load, save: save, literal: literal, select: select, select1: select1 };
