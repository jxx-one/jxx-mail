# jxx-mail

基于 [Cloud Mail](https://github.com/maillab/cloud-mail)（MIT）二次开发的邮箱服务平台，运行在 Cloudflare Workers 上：一个域名即可开通多个邮箱账号，收发邮件、存储附件、管理与统计全部在 Cloudflare 侧完成。

## 功能特性

- **低成本部署**：整套服务跑在 Cloudflare Workers 上，无需自建服务器
- **响应式界面**：自动适配 PC 与移动端浏览器，支持 PWA
- **邮件收发**：集成 Cloudflare Email 与 Resend 发送邮件，支持群发
- **附件存储**：收发附件使用 R2 对象存储
- **邮件推送**：收到邮件后可转发到 Telegram 机器人或其他邮箱
- **实时通知**：基于 Durable Object 的 WebSocket 推送
- **管理员与权限**：用户、邮件管理，RBAC 权限控制资源与用量
- **开放 API**：批量创建用户、多条件查询邮件
- **验证码识别**：使用 Workers AI 自动识别邮件中的验证码
- **数据可视化**：ECharts 展示系统与用户邮件增长数据
- **个性化设置**：自定义站点标题、登录背景、透明度
- **人机验证**：集成 Turnstile，防止批量注册

## 本次二开新增功能

| 功能 | 说明 |
| --- | --- |
| **邮件导出 .eml** | 邮件详情页一键导出标准 `.eml`，含邮件头、HTML/纯文本正文、内嵌 CID 图片和附件，可在 Outlook / Thunderbird 打开；同时提供 JWT 和 public API |
| **个人邮件模板** | 写信页保存当前主题、正文、附件为模板；支持插入、更新、重命名、删除；模板跟随账号同步 |
| **通讯录与自动补全** | 独立通讯录页面（搜索/新增/编辑/删除）；写信时收件人、抄送、密送按姓名或邮箱前缀自动补全，并合并最近联系人 |
| **OpenAI 兼容邮件翻译** | 后台配置 Base URL、API Key 并读取模型；用户选择目标语言和模型后，只翻译邮件正文并保留原 HTML 排版，支持原文/译文切换；结果缓存 3 天 |

## 技术栈

| 层 | 选型 |
| --- | --- |
| 运行平台 | Cloudflare Workers |
| Web 框架 | Hono |
| 数据库 | Cloudflare D1 + Drizzle ORM |
| 缓存 | Cloudflare KV |
| 文件存储 | Cloudflare R2 |
| 实时推送 | Durable Objects（WebSocket） |
| 邮件 | Cloudflare Email / Resend |
| 翻译 | OpenAI 兼容接口（Chat Completions + Models） |
| HTML 解析 | linkedom（邮件翻译文本节点处理） |
| 前端 | Vue 3 + Vite + Element Plus + Pinia + vue-i18n |
| 包管理 | pnpm |

## 目录结构

```text
jxx-mail
├── mail-worker/                后端 Worker
│   ├── src/
│   │   ├── api/                HTTP 接口（含 template/contact/translate）
│   │   ├── service/            业务逻辑
│   │   ├── dao/                D1 数据访问
│   │   ├── entity/             Drizzle 表定义
│   │   ├── email/              收信与发信
│   │   ├── websocket/          实时推送（Durable Object）
│   │   ├── init/               建表与逐版本迁移（v3_7 ~ v3_9）
│   │   ├── security/           鉴权与权限
│   │   └── hono/               路由与中间件
│   ├── wrangler.toml           生产部署配置
│   ├── wrangler-dev.toml       本地开发配置
│   └── test/                   单元测试
├── mail-vue/                   前端 Vue 3 应用
│   ├── src/
│   │   ├── views/contact/      通讯录页面
│   │   └── request/            template/contact/translate 接口封装
│   ├── .env.dev                本地开发环境变量
│   ├── .env.release            发布构建环境变量（产物输出到 mail-worker/dist）
│   └── vite.config.js
└── .github/                    CI 与 Issue 模板
```

## 本地开发

前置：Node.js 20+、pnpm（本项目在 Node 26 / pnpm 11 下验证）。

1. 安装依赖

   ```bash
   cd mail-vue && pnpm install
   cd ../mail-worker && pnpm install
   ```

2. 配置本地变量 `mail-worker/.dev.vars`（该文件已被 .gitignore 忽略）

   ```dotenv
   admin = "admin@example.com"
   password = "your-local-password"
   jwt_secret = "any-random-string"
   ```

   邮箱域名列表与 D1/KV 绑定沿用 `wrangler-dev.toml` 中的配置。注意：`password` 不能为空，否则初始化时不会创建管理员账号。

3. 构建前端（产物输出到 `mail-worker/dist`）

   ```bash
   cd mail-vue && pnpm build
   ```

4. 启动本地服务

   ```bash
   cd mail-worker
   pnpm exec wrangler dev --config wrangler-dev.toml --port 8787
   ```

5. 首次启动后初始化数据库（把 `<jwt_secret>` 换成第 2 步的值）

   ```bash
   curl http://127.0.0.1:8787/api/init/<jwt_secret>
   ```

6. 打开 <http://127.0.0.1:8787>，用 `admin` 与 `password` 登录

前端热更新开发：`cd mail-vue && pnpm dev`，开发环境默认把 API 请求发往 `http://127.0.0.1:8787/api`。

本地 D1 / KV 数据保存在 `mail-worker/.wrangler/state`，删除后重新执行第 5 步即可得到全新环境。

### 单元测试

```bash
cd mail-worker
pnpm test:unit
```

当前覆盖 `.eml` 构造、邮件图片改写、导出服务和翻译 HTML 处理，共 16 个测试。

## 数据库迁移

本项目通过 `/api/init/<jwt_secret>` 逐版本执行迁移。已有部署升级后，需要再访问一次该地址，让新表和新字段生效。

| 版本 | 内容 |
| --- | --- |
| v3_7 | `template` / `template_att`（个人邮件模板） |
| v3_8 | `contact`（通讯录） |
| v3_9 | `setting` 的 `translate_*` 翻译配置字段 |

## 新增 API

以下接口默认要求 JWT 登录；public 接口使用开放 API Token。

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/api/email/export?emailId=` | 导出邮件为 `.eml`（本人或管理员） |
| POST | `/api/public/exportEmail` | 通过 public token 导出 `.eml` |
| GET | `/api/template/list` | 模板列表 |
| GET | `/api/template/detail?templateId=` | 模板详情（含附件 base64） |
| POST | `/api/template/save` | 新建/更新模板 |
| POST | `/api/template/rename` | 重命名模板 |
| DELETE | `/api/template/delete?templateId=` | 删除模板及 R2 附件 |
| GET | `/api/contact/list` | 通讯录列表 |
| POST | `/api/contact/save` | 新建/更新联系人 |
| DELETE | `/api/contact/delete?contactId=` | 删除联系人 |
| GET | `/api/email/translate/config` | 用户可用的翻译开关和模型列表 |
| POST | `/api/email/translate` | 翻译邮件正文 |
| POST | `/api/setting/translateModels` | 管理员读取 OpenAI 兼容模型列表 |

## 翻译配置

1. 登录管理员账号，进入 **系统设置 → 翻译设置**。
2. 填写 OpenAI 兼容接口地址：
   - DeepSeek：`https://api.deepseek.com`
   - OpenAI：`https://api.openai.com/v1`
3. 填写 API Key（已配置时只显示掩码，留空表示不修改）。
4. 点击 **读取模型**，选择默认模型和默认目标语言。
5. 打开 **启用翻译** 并保存。

用户打开邮件详情后，点击翻译图标，选择目标语言和模型即可。翻译只替换邮件正文，保留原 HTML 标签、样式、图片和链接；翻译结果写入 KV 缓存，**3 天**后过期并重新调用模型。

API Key 存储在 D1 中，系统设置接口只返回掩码，普通用户接口不会返回 Key。建议仅通过 HTTPS 访问后台并使用权限受限的管理员账号。

## 部署

1. 在 Cloudflare 创建 D1 数据库、KV 命名空间和 R2 存储桶
2. 填写 `mail-worker/wrangler.toml`：`d1_databases`、`kv_namespaces`、`r2_buckets` 三段绑定，以及 `[vars]` 中的 `admin`、`password`、`jwt_secret`、`domain`
3. 构建并部署（`[build].command` 会自动构建前端）

   ```bash
   cd mail-worker
   pnpm exec wrangler deploy
   ```

4. 部署完成后访问 `https://<你的域名>/api/init/<jwt_secret>` 初始化数据库、管理员，并执行 v3_7 ~ v3_9 迁移

收信需要在 Cloudflare 配置 Email Routing，发信可使用 Cloudflare Email Sending 或 Resend。

翻译功能不需要额外的 Workers AI 绑定；在后台配置 OpenAI 兼容服务即可。若使用外部翻译服务，请确保 Workers 可以访问对应地址。

也可以使用 `.github/workflows/deploy-cloudflare.yml` 通过 GitHub Actions 部署，需在仓库 Secrets 中配置 `CLOUDFLARE_API_TOKEN`、`CLOUDFLARE_ACCOUNT_ID`、`D1_DATABASE_ID`、`KV_NAMESPACE_ID` 等变量。

## 许可证

本项目使用 MIT 许可证，见 [LICENSE](LICENSE)。本项目基于 Cloud Mail 二次开发，原始版权声明保留在 LICENSE 中。
