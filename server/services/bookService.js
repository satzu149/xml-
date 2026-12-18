'use strict';
const store = require('./store');
const config = require('../config');

// 可查询字段统一映射：id / seller 在 books.xml 中是属性（@id / @seller），其余是子元素
const FIELD_XPATH = {
  id: '@id',
  title: 'title',
  author: 'author',
  category: 'category',
  price: 'price',
  condition: 'condition',
  seller: '@seller',
  publishDate: 'publishDate',
  status: 'status',
  contact: 'contact',
  desc: 'desc'
};
const FIELDS = Object.keys(FIELD_XPATH);

function load() {
  return store.load(config.FILES.books);
}

function save(doc) {
  store.save(doc, config.FILES.books);
}

// XPath 字符串字面量由数据访问层统一处理
function literal(value) { return store.literal(value); }

function text(node, name) {
  const n = store.select1(name, node);
  return n ? String(n.textContent || '').trim() : '';
}

function toObj(node) {
  return {
    id: node.getAttribute('id') || text(node, 'bookId') || '',
    // 兼容两种写法：@seller 属性 / <seller> 子元素 / <sellerName> 昵称
    seller: node.getAttribute('seller') || text(node, 'sellerName') || text(node, 'seller') || '',
    title: text(node, 'title'),
    author: text(node, 'author'),
    category: text(node, 'category'),
    price: Number(text(node, 'price')) || 0,
    condition: text(node, 'condition'),
    publishDate: text(node, 'publishDate'),
    status: text(node, 'status'),
    contact: text(node, 'contact'),
    desc: text(node, 'desc') || text(node, 'description')
  };
}

// 服务端 XPath 检索：精确 / 模糊
function filter(params) {
  params = params || {};
  const doc = load();
  const conds = [];

  if (params.category) conds.push('category=' + literal(params.category));

  const keyword = String(params.q || '').trim();
  if (keyword) {
    if (params.field === 'all') {
      // 综合检索：书名 / 作者 / 编号 / 分类 / 卖家任一命中即可
      const paths = ['title', 'author', '@id', 'category', '@seller'];
      const parts = paths.map(function (path) {
        return params.mode === 'exact'
          ? path + '=' + literal(keyword)
          : 'contains(' + path + ', ' + literal(keyword) + ')';
      });
      conds.push('(' + parts.join(' or ') + ')');
    } else {
      const field = FIELDS.indexOf(params.field) >= 0 ? params.field : 'title';
      const path = FIELD_XPATH[field];
      if (params.mode === 'exact') {
        conds.push(path + '=' + literal(keyword));
      } else {
        conds.push('contains(' + path + ', ' + literal(keyword) + ')');
      }
    }
  }

  const expr = '//book' + (conds.length ? '[' + conds.join(' and ') + ']' : '');
  return store.select(expr, doc).map(toObj);
}

function escapeXml(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// 把检索结果序列化成 XML 片段，供前端 XSLT 渲染
function toXml(list) {
  const rows = list.map(function (b) {
    return [
      '  <book id="' + escapeXml(b.id) + '" seller="' + escapeXml(b.seller) + '">',
      '    <title>' + escapeXml(b.title) + '</title>',
      '    <author>' + escapeXml(b.author) + '</author>',
      '    <category>' + escapeXml(b.category) + '</category>',
      '    <price>' + b.price.toFixed(2) + '</price>',
      '    <condition>' + escapeXml(b.condition) + '</condition>',
      '    <publishDate>' + escapeXml(b.publishDate) + '</publishDate>',
      '    <status>' + escapeXml(b.status) + '</status>',
      '    <contact>' + escapeXml(b.contact) + '</contact>',
      '    <desc>' + escapeXml(b.desc) + '</desc>',
      '  </book>'
    ].join('\n');
  });
  return '<?xml version="1.0" encoding="UTF-8"?>\n<books>\n' + rows.join('\n') + '\n</books>';
}

function bySeller(seller) {
  const doc = load();
  return store.select('//book[@seller=' + literal(seller) + ']', doc).map(toObj);
}

function nextId(doc) {
  const ids = store.select('//book/@id', doc).map(function (a) {
    return Number(String(a.value).replace(/^B/, '')) || 0;
  });
  return 'B' + String(Math.max.apply(null, ids.concat([100000])) + 1);
}

function addChild(doc, parent, name, value) {
  const el = doc.createElement(name);
  el.appendChild(doc.createTextNode(String(value == null ? '' : value)));
  parent.appendChild(el);
}

function validate(data) {
  if (!String(data.title || '').trim()) return '请填写书名';
  if (!String(data.author || '').trim()) return '请填写作者';
  if (!String(data.category || '').trim()) return '请选择分类';
  const price = Number(data.price);
  if (!isFinite(price) || price <= 0) return '价格必须为正数';
  return '';
}

// 发布图书：追加写入 books.xml
function create(data, user) {
  const err = validate(data);
  if (err) return { ok: false, msg: err };

  const doc = load();
  const book = doc.createElement('book');
  book.setAttribute('id', nextId(doc));
  book.setAttribute('seller', String(user.name || user.username));

  addChild(doc, book, 'title', String(data.title).trim());
  addChild(doc, book, 'author', String(data.author).trim());
  addChild(doc, book, 'category', String(data.category).trim());
  addChild(doc, book, 'price', Number(data.price).toFixed(2));
  addChild(doc, book, 'condition', String(data.condition || '八成新').trim());
  addChild(doc, book, 'publishDate', today());
  addChild(doc, book, 'status', String(data.status || '在售').trim());
  addChild(doc, book, 'contact', String(data.contact || '').trim());
  addChild(doc, book, 'desc', String(data.desc || '').trim());

  doc.documentElement.appendChild(book);
  save(doc);
  return { ok: true, book: toObj(book) };
}

// 修改：只允许本人或管理员
function update(id, data, user) {
  const err = validate(data);
  if (err) return { ok: false, msg: err };

  const doc = load();
  const book = store.select1('//book[@id=' + literal(id) + ']', doc);
  if (!book) return { ok: false, msg: '图书不存在' };
  if (user.role !== 'admin' && book.getAttribute('seller') !== user.name) {
    return { ok: false, msg: '只能修改自己发布的图书' };
  }

  [['title', 'title'], ['author', 'author'], ['category', 'category'], ['price', 'price'],
    ['condition', 'condition'], ['status', 'status'], ['contact', 'contact'], ['desc', 'desc']]
    .forEach(function (pair) {
      if (data[pair[0]] === undefined) return;
      const value = pair[0] === 'price' ? Number(data.price).toFixed(2) : String(data[pair[0]] == null ? '' : data[pair[0]]).trim();
      let node = store.select1(pair[1], book);
      if (!node) {
        node = doc.createElement(pair[1]);
        book.appendChild(node);
      }
      node.textContent = value;
    });

  save(doc);
  return { ok: true, book: toObj(book) };
}

function remove(id, user) {
  const doc = load();
  const book = store.select1('//book[@id=' + literal(id) + ']', doc);
  if (!book) return { ok: false, msg: '图书不存在' };
  if (user.role !== 'admin' && book.getAttribute('seller') !== user.name) {
    return { ok: false, msg: '只能删除自己发布的图书' };
  }
  book.parentNode.removeChild(book);
  save(doc);
  return { ok: true };
}

function today() {
  const d = new Date();
  const p = function (n) { return String(n).padStart(2, '0'); };
  return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
}

module.exports = {
  filter: filter,
  toXml: toXml,
  bySeller: bySeller,
  create: create,
  update: update,
  remove: remove
};
