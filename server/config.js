'use strict';
const path = require('path');

const ROOT = path.join(__dirname, '..');

module.exports = {
  PORT: Number(process.env.PORT || 8080),
  ROOT: ROOT,
  DATA_DIR: path.join(ROOT, 'data'),
  UI_DIR: path.join(ROOT, 'UI'),
  FILES: {
    users: path.join(ROOT, 'data', 'users.xml'),
    books: path.join(ROOT, 'data', 'books.xml'),
    categories: path.join(ROOT, 'data', 'categories.xml'),
    logs: path.join(ROOT, 'data', 'logs.xml')
  }
};
