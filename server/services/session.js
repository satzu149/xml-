'use strict';
const crypto = require('crypto');

const users = new Map();
const TTL = 2 * 60 * 60 * 1000; // 2 小时

function create(user) {
  const token = crypto.randomBytes(24).toString('hex');
  users.set(token, { user: user, expire: Date.now() + TTL });
  return token;
}

function get(token) {
  const item = users.get(token);
  if (!item) return null;
  if (item.expire < Date.now()) { users.delete(token); return null; }
  return item.user;
}

function remove(token) {
  users.delete(token);
}

module.exports = { create: create, get: get, remove: remove };
