# 校园二手图书交易平台

基于 XML 文件存储的 Web 小型应用系统，属于《XML 技术》课程期末设计。系统采用「UI 表示层 → services 业务逻辑层 → store.js 数据访问层 → XML 文件」的三层架构，不使用数据库，全部业务数据以 XML 文件持久化。

## 功能特性

- **图书交易**：发布、修改、删除图书，按分类/价格/书名/作者/编号/发布时间检索与排序，支持自定义分页（每页 5 / 10 / 20 / 全部）。
- **用户体系**：注册、登录、退出；密码采用「随机盐 + SHA-256」散列存储，不保存明文。
- **权限控制**：令牌鉴权；只能修改、删除自己发布的图书；分类管理、操作日志仅管理员可操作或查看。
- **XML 技术实践**：XML Schema 约束、XPath 精确/模糊查询、XSLT 格式化输出、AJAX 提交 XML 数据。
- **审计与分类**：操作日志写入 `logs.xml`，支持按用户/操作/详情检索；提供分类浏览与管理。
- **9 个页面**：首页、图书大厅、我的发布、发布图书、图书详情、分类管理、操作日志、登录、注册。

## 技术栈

- 后端：Node.js 原生 `http` 模块，无 Web 框架
- 依赖：`@xmldom/xmldom`（XML DOM 解析）、`xpath`（XPath 查询）
- 前端：原生 HTML / CSS / JavaScript，`fetch` 发起 AJAX，浏览器 `XSLTProcessor` 执行 XSLT
- 数据：4 个 XML 文件 + 1 个 XML Schema

## 目录结构

```
.
├── server.js                   # 启动入口与路由
├── package.json
├── 启动.bat                    # Windows 双击启动
├── 使用说明.txt / 启动步骤.md / 答辩解释.txt
├── data/                       # XML 数据层
│   ├── users.xml               # 用户（盐:散列值）
│   ├── books.xml               # 图书（引用 books.xsd）
│   ├── categories.xml          # 分类
│   ├── logs.xml                # 操作日志
│   └── books.xsd               # 图书 XML Schema
├── server/
│   ├── config.js               # 端口与数据文件路径
│   └── services/
│       ├── store.js            # XML 加载/序列化、XPath 查询、字面量安全封装
│       ├── userService.js      # 注册、登录、加盐散列、唯一性校验
│       ├── bookService.js      # 图书增删改查
│       ├── categoryService.js  # 分类查询与新增
│       ├── logService.js       # 日志写入与检索
│       └── session.js          # 内存会话令牌（2 小时有效）
└── UI/
    ├── index.html / main.html / mine.html / publish.html / book-detail.html
    ├── categories.html / logs.html / login.html / register.html
    ├── css/style.css
    ├── js/app.js               # XSLT 渲染、分页、检索、表单
    ├── js/common.js            # AJAX、令牌、导航、XML 封装
    └── xsl/books.xsl / xsl/logs.xsl
```

## 快速开始

需要 Node.js。仓库未提交 `node_modules`，首次运行先安装依赖：

```bash
npm install
```

启动服务（Windows 也可直接双击 `启动.bat`）：

```bash
node server.js
```

浏览器访问：**http://127.0.0.1:8080/index.html**  
注意路径是根路径 `/index.html`，不是 `/UI/index.html`。

端口被占用时：

```bash
# PowerShell
$env:PORT=8081; node server.js
# CMD
set PORT=8081 && node server.js
```

然后访问 `http://127.0.0.1:8081/index.html`。关闭服务按 `Ctrl + C`。

## 测试账号

| 账号 | 密码 | 说明 |
|---|---|---|
| `admin` | `admin123` | 管理员，可管理分类、查看日志 |
| `lisi` | `123456` | 普通用户，名下已有 5 本在售图书 |

也可以在注册页新建账号，注册后自动登录。

## 页面入口

| 页面 | 地址 |
|---|---|
| 首页 | `/index.html` |
| 图书大厅 | `/main.html` |
| 我的发布 | `/mine.html` |
| 发布图书 | `/publish.html` |
| 图书详情 | `/book-detail.html?id=B100001` |
| 分类管理 | `/categories.html` |
| 操作日志 | `/logs.html` |
| 登录 | `/login.html` |
| 注册 | `/register.html` |

## 主要接口

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/api/me` | 当前登录用户 |
| POST | `/api/register` | 注册（自动登录） |
| POST | `/api/login` | 登录，返回 token |
| POST | `/api/logout` | 退出 |
| GET | `/api/books?category=&field=&mode=&q=` | 检索图书，返回 XML 片段 |
| POST | `/api/books` | 发布图书（需登录，JSON / XML 均可） |
| PUT | `/api/books/:id` | 修改图书（需登录，限本人或管理员） |
| DELETE | `/api/books/:id` | 删除图书（需登录，限本人或管理员） |
| GET | `/api/mybooks` | 我的发布（需登录） |
| GET | `/api/categories` | 分类列表 |
| POST | `/api/categories` | 新增分类（管理员） |
| DELETE | `/api/categories/:id` | 删除分类（管理员） |
| GET | `/api/logs` | 日志检索（JSON，管理员） |
| GET | `/api/logs/xml` | 日志检索（XML，供 XSL 使用，管理员） |

敏感接口需在请求头携带 `Authorization: Bearer <token>`。

## XML 技术要点

- **Schema**：`books.xsd` 约束元素顺序、类型（`xs:decimal`、`xs:date`）与必填属性，`books.xml` 通过 `noNamespaceSchemaLocation` 引用。
- **XSLT**：`books.xsl`、`logs.xsl` 使用 `xsl:sort` 排序，`books.xsl` 用 `format-number()` 格式化价格，浏览器端 `XSLTProcessor` 转换。
- **XPath**：后端执行精确查询与 `contains()` 模糊查询，条件统一用字面量封装防止注入。
- **XML 提交**：前端 `buildBookXml()` 把表单封装为 `<book>` XML，以 `application/xml` 提交；后端解析后写入 XML 文件，同时兼容 JSON。

## 数据说明

- 数据全部存放在 `data/` 目录，服务采用「读整份 XML → 修改 → 整体写回」的方式，无数据库。
- 删除 `data/` 下的记录即删除数据，操作前建议备份。
- 会话令牌保存在内存中，服务重启后需重新登录；令牌在浏览器中存于 `localStorage`。
