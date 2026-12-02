# .eml 邮件导出 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [x]`) syntax for tracking.

**Goal:** 在邮件详情页增加“导出为 .eml”按钮，并提供 JWT/public API，把库中邮件重建为可在 Outlook/Thunderbird 打开的标准 MIME 文件。

**Architecture:** `eml-builder` 负责纯 MIME 拼装，`eml-html` 负责把正文里的 `{{domain}}`/`cid:`/`data:` 图片改写成内嵌 part，`email-export-service` 负责鉴权、查 D1、取附件字节并组装响应。前端只负责请求 blob 和触发下载。

**Tech Stack:** Cloudflare Workers + Hono, D1/Drizzle, R2/KV/S3, Vue 3 + axios + Element Plus，`linkedom` 已在依赖中。

**Spec:** 本次对话确认的设计（2026-12-02）。核心约束：不保存原始 MIME，导出由数据库字段 + 附件存储重建；历史邮件也要可用。

## Global Constraints

- Workers 运行时，不使用 Node 专有 API；MIME 使用 CRLF。
- 后端保持 ESM、tab 缩进；前端保持现有风格。
- 不新增数据库表/字段，不新增迁移，不新增 RBAC 权限项。
- `/api/email/export` 走现有 JWT；非管理员只能导出 `email.user_id` 等于自己的邮件，管理员可导出任意邮件。
- `/api/public/exportEmail` 走现有 public token（与 `/public/emailList` 同一套鉴权）。
- 附件取数不能只用 `attService.selectByEmailIds`，它只返回 `type=ATT`；导出需要 `ATT` 和 `EMBED` 两类。
- 导出响应：`Content-Type: message/rfc822; charset=utf-8`，`Content-Disposition: attachment`。
- 中英文案同时补齐。

## Review Focus

- **越权导出**：用户猜到别人的 `emailId` 时服务端必须拒绝；管理员放行。
- **头部注入**：主题、发件人名、附件名中的 CR/LF 不能变成新邮件头。
- **内嵌图 CID**：正文 `{{domain}}attachments/...` 必须变成 `cid:` 并出现在 `multipart/related`，否则导出的图是死链。
- **空正文/无附件**：仍要生成结构合法的 MIME，不能出现悬空 boundary。
- **非 ASCII 主题和附件名**：分别用 RFC 2047、RFC 2231 编码；用 Python `email` 模块解析验证。

---

### Task 1: 纯 MIME 构造器

**Files:**
- Create: `mail-worker/src/utils/eml-builder.js`
- Create: `mail-worker/test/eml-builder.spec.js`
- Create: `mail-worker/vitest.unit.config.js`
- Modify: `mail-worker/package.json`（新增 `test:unit` 脚本）

**Interfaces:**
- Consumes: 无。
- Produces:
  - `buildEml({ email, html, text, inlineParts, attachments }) -> string`
  - `emlFileName(email) -> string`
  - `contentDisposition(filename) -> string`
  - part: `{ contentId?: string, mimeType: string, filename: string, content: Uint8Array }`

- [x] **Step 1: 写失败测试**

```js
// mail-worker/test/eml-builder.spec.js
import { describe, it, expect } from 'vitest';
import { buildEml, emlFileName } from '../src/utils/eml-builder.js';

const email = {
  emailId: 42, sendEmail: 'alice@example.com', name: 'Alice',
  recipient: JSON.stringify([{ address: 'bob@example.com', name: 'Bob' }]),
  cc: '[]', bcc: '[]', subject: 'Hello 世界',
  createTime: '2026-12-02 03:04:05', messageId: '<abc@example.com>',
  inReplyTo: '', relation: '', toEmail: 'bob@example.com', toName: 'Bob',
};

it('builds RFC 5322 headers', () => {
  const eml = buildEml({ email, html: '<p>hi</p>', text: 'hi' });
  expect(eml).toContain('From: Alice <alice@example.com>');
  expect(eml).toContain('To: Bob <bob@example.com>');
  expect(eml).toContain('Subject: =?UTF-8?B?');
  expect(eml).toMatch(/Date: .*\+0000/);
  expect(eml).toContain('Message-ID: <abc@example.com>');
  expect(eml).toContain('MIME-Version: 1.0');
});

it('builds mixed/related/alternative with CID and attachment', () => {
  const eml = buildEml({
    email, html: '<p>hi</p>', text: 'hi',
    inlineParts: [{ contentId: '<img1@example.com>', mimeType: 'image/png', filename: 'a.png', content: new Uint8Array([1, 2, 3]) }],
    attachments: [{ mimeType: 'application/pdf', filename: '报告.pdf', content: new Uint8Array([4, 5, 6]) }],
  });
  expect(eml).toContain('multipart/mixed');
  expect(eml).toContain('multipart/related');
  expect(eml).toContain('multipart/alternative');
  expect(eml).toContain('Content-ID: <img1@example.com>');
  expect(eml).toContain('Content-Disposition: inline');
  expect(eml).toContain('Content-Disposition: attachment');
  expect(eml).toContain("filename*=UTF-8''%E6%8A%A5%E5%91%8A.pdf");
});

it('uses CRLF and escapes header newlines', () => {
  const eml = buildEml({ email: { ...email, subject: 'a\r\nBcc: evil@example.com' }, html: 'x' });
  expect(eml).not.toMatch(/(?<!\r)\n/);
  expect(eml.split('\r\n').some(line => line === 'Bcc: evil@example.com')).toBe(false);
});

it('sanitizes the download filename', () => {
  expect(emlFileName({ ...email, subject: 'a/b:c*?' })).toBe('a_b_c__.eml');
  expect(emlFileName({ ...email, subject: '   ' })).toBe('email-42.eml');
});
```

- [x] **Step 2: 跑测试确认失败**

Run: `cd mail-worker && pnpm install && pnpm test:unit`
Expected: FAIL，找不到 `eml-builder.js` 或 `test:unit`。

- [x] **Step 3: 实现 `eml-builder.js`**

要点：
- 头部：From/To/Cc/Bcc/Subject/Date/Message-ID/In-Reply-To/References/MIME-Version。
- `Subject` 和显示名用 RFC 2047 `=?UTF-8?B?...?=`，按 45 字节切分并折行。
- `Date` 把 `YYYY-MM-DD HH:MM:SS` 当 UTC，输出 `... +0000`。
- `recipient`/`cc`/`bcc` 是 JSON 数组；`recipient` 为空时回退 `toEmail`/`toName`。
- 正文 text/html 用 base64；有 text 和 html 时用 `multipart/alternative`。
- 有内嵌 part 时外层 `multipart/related`，再有普通附件时最外层 `multipart/mixed`。
- 附件名同时写 ASCII fallback 和 `filename*=UTF-8''...`；`Content-Type` 写 `name=` + `name*=`。
- 所有行用 CRLF；base64 每 76 字符换行；boundary 用随机值。
- `Message-ID` 缺失时生成 `<email-${emailId}@${sendEmail 域名}>`。

- [x] **Step 4: 跑测试确认通过**

Run: `cd mail-worker && pnpm test:unit`
Expected: PASS（4 个测试）。

- [x] **Step 5: Commit**

```bash
git add mail-worker/src/utils/eml-builder.js mail-worker/test/eml-builder.spec.js mail-worker/vitest.unit.config.js mail-worker/package.json
git commit -m "feat: add MIME builder for .eml export"
```

---

### Task 2: 正文图片改写 + 导出服务

**Files:**
- Create: `mail-worker/src/utils/eml-html.js`
- Create: `mail-worker/test/eml-html.spec.js`
- Create: `mail-worker/src/service/email-export-service.js`

**Interfaces:**
- Consumes: `buildEml`, `emlFileName`, `contentDisposition`（Task 1）。
- Produces:
  - `rewriteInlineImages({ html, attachments, origin, createId? }) -> { html, usedKeys: Set<string>, dataParts: Array<{ contentId, mimeType, filename, content: Uint8Array }> }`
  - `emailExportService.export(c, emailId, { userId, isAdmin }) -> Promise<Response>`

- [x] **Step 1: 写失败测试**

```js
// mail-worker/test/eml-html.spec.js
import { it, expect } from 'vitest';
import { rewriteInlineImages } from '../src/utils/eml-html.js';

it('turns stored images into cid references', () => {
  const out = rewriteInlineImages({
    html: '<p>x</p><img src="{{domain}}attachments/a.png"><img src="cid:b@x"><img src="data:image/png;base64,AQID">',
    attachments: [
      { key: 'attachments/a.png', contentId: '<a@x>', mimeType: 'image/png', filename: 'a.png', type: 1 },
      { key: 'attachments/b.png', contentId: '<b@x>', mimeType: 'image/png', filename: 'b.png', type: 1 },
    ],
    origin: 'https://mail.example.com',
  });
  expect(out.html).toContain('src="cid:a@x"');
  expect(out.html).toContain('src="cid:b@x"');
  expect(out.html).toMatch(/src="cid:[a-f0-9]{32}"/);
  expect(out.usedKeys.has('attachments/a.png')).toBe(true);
  expect(out.dataParts).toHaveLength(1);
  expect([...out.dataParts[0].content]).toEqual([1, 2, 3]);
});
```

- [x] **Step 2: 跑测试确认失败**

Run: `cd mail-worker && pnpm test:unit`
Expected: FAIL，找不到 `eml-html.js`。

- [x] **Step 3: 实现 `eml-html.js`**

要点：
- 用 `linkedom` 的 `parseHTML` 遍历 `<img>`。
- `{{domain}}<key>`：按 `key` 找附件；命中则写 `cid:<contentId>`（没有 contentId 就生成 32 位 id）并加入 `usedKeys`；未命中则改成 `${origin}/oss/<key>`。
- `cid:<id>`：按归一化 contentId 找附件，命中则加入 `usedKeys`。
- `data:`：base64 或 URL 编码解码成 `Uint8Array`，生成 contentId，加入 `dataParts`，src 改成 `cid:`。
- 其余外链保持不动。
- 序列化后再把剩余 `{{domain}}<key>` 统一替换成 `${origin}/oss/<key>`。

- [x] **Step 4: 实现 `email-export-service.js`**

要点：
- `export` 先用 ORM 查 `email_id` + `isDel=NORMAL`；不存在抛 `BizError(t('emailNotExist'))`。
- `isAdmin` 为 false 且 `row.userId !== userId` 时抛 `BizError(t('noExportPerm'), 403)`。
- 查 `attachments` 表该 `emailId` 的全部行（不要过滤 type）。
- `origin = new URL(c.req.url).origin`；调用 `rewriteInlineImages`。
- `loadParts`：按唯一 `key` 调 `r2Service.getObj`，兼容 `ArrayBuffer`/`Uint8Array`/`Response`/R2ObjectBody；`usedKeys` 或 `type===EMBED` 的进 `inlineParts`，其余进 `attachments`。
- 合并 `dataParts` 到 `inlineParts`。
- `buildEml` 后返回 `new Response(eml, { headers: { 'Content-Type': 'message/rfc822; charset=utf-8', 'Content-Disposition': contentDisposition(emlFileName(row)), 'Cache-Control': 'private, no-store' } })`。

- [x] **Step 5: 跑单测 + 语法检查**

Run:
```bash
cd mail-worker && pnpm test:unit
node --check src/service/email-export-service.js
```
Expected: PASS；语法检查无输出。

- [x] **Step 6: Commit**

```bash
git add mail-worker/src/utils/eml-html.js mail-worker/test/eml-html.spec.js mail-worker/src/service/email-export-service.js
git commit -m "feat: build .eml from stored mail and attachments"
```

---

### Task 3: 后端路由与文案

**Files:**
- Modify: `mail-worker/src/api/email-api.js`
- Modify: `mail-worker/src/api/public-api.js`
- Modify: `mail-worker/src/i18n/zh.js`
- Modify: `mail-worker/src/i18n/en.js`

**Interfaces:**
- Consumes: `emailExportService.export`（Task 2）。
- Produces:
  - `GET /api/email/export?emailId=<id>`
  - `POST /api/public/exportEmail` body `{ emailId }`

- [x] **Step 1: 加 JWT 路由**

在 `email-api.js` 增加：
```js
app.get('/email/export', async (c) => {
  const user = userContext.getUser(c);
  return emailExportService.export(c, c.req.query('emailId'), {
    userId: user.userId,
    isAdmin: user.email === c.env.admin,
  });
});
```
注意：直接返回 `Response`，不要包 `result.ok`。

- [x] **Step 2: 加 public 路由**

在 `public-api.js` 增加：
```js
app.post('/public/exportEmail', async (c) => {
  const { emailId } = await c.req.json();
  return emailExportService.export(c, emailId, { isAdmin: true });
});
```

- [x] **Step 3: 加文案**

`mail-worker/src/i18n/zh.js`：
```js
emailNotExist: '邮件不存在',
noExportPerm: '无权导出该邮件',
```
`en.js`：
```js
emailNotExist: 'Mail does not exist',
noExportPerm: 'No permission to export this email',
```

- [x] **Step 4: 语法检查**

Run:
```bash
cd mail-worker && node --check src/api/email-api.js && node --check src/api/public-api.js
```
Expected: 无输出。

- [x] **Step 5: Commit**

```bash
git add mail-worker/src/api/email-api.js mail-worker/src/api/public-api.js mail-worker/src/i18n/zh.js mail-worker/src/i18n/en.js
git commit -m "feat: expose .eml export endpoints"
```

---

### Task 4: 前端请求与 axios blob 分支

**Files:**
- Modify: `mail-vue/src/axios/index.js`
- Modify: `mail-vue/src/request/email.js`

**Interfaces:**
- Consumes: `GET /api/email/export`。
- Produces: `emailExport(emailId) -> Promise<AxiosResponse<Blob>>`。

- [x] **Step 1: axios 支持 raw 响应**

在成功拦截器最前面加：
```js
if (res.config.raw) {
    return Promise.resolve(res)
}
```
避免 blob 被当成 JSON 的 `{ code, message, data }` 解析。

- [x] **Step 2: 增加请求函数**

`mail-vue/src/request/email.js`：
```js
export function emailExport(emailId) {
    return http.get('/email/export', { params: { emailId }, responseType: 'blob', raw: true });
}
```

- [x] **Step 3: Commit**

```bash
git add mail-vue/src/axios/index.js mail-vue/src/request/email.js
git commit -m "feat: add frontend .eml export request"
```

---

### Task 5: 详情页下载按钮与文案

**Files:**
- Modify: `mail-vue/src/views/content/index.vue`
- Modify: `mail-vue/src/i18n/zh.js`
- Modify: `mail-vue/src/i18n/en.js`

**Interfaces:**
- Consumes: `emailExport`（Task 4）。
- Produces: 详情页工具栏的下载按钮。

- [x] **Step 1: 加按钮**

在 `header-actions` 里、删除按钮之后加：
```html
<el-tooltip effect="dark" :content="$t('exportEml')" placement="bottom">
  <Icon v-if="email.emailId" class="icon" icon="material-symbols:download-rounded" width="19" height="19" @click="handleExport"/>
</el-tooltip>
```

- [x] **Step 2: 加下载逻辑**

在 `<script setup>` 中导入 `emailExport`，并增加：
```js
const exporting = ref(false)

async function handleExport() {
  const id = email.value?.emailId
  if (!id || exporting.value) return
  exporting.value = true
  try {
    const res = await emailExport(id)
    const data = res.data
    const type = data?.type || res.headers?.['content-type'] || ''
    if (String(type).includes('application/json')) {
      const error = JSON.parse(await data.text())
      ElMessage.error(error.message || t('exportFailed'))
      return
    }
    const blob = data instanceof Blob ? data : new Blob([data], { type: 'message/rfc822' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = emlFileName(email.value)
    document.body.appendChild(link)
    link.click()
    link.remove()
    URL.revokeObjectURL(url)
  } finally {
    exporting.value = false
  }
}

function emlFileName(mail) {
  const subject = String(mail?.subject || '').trim()
  const base = subject.replace(/[\\/:*?"<>|\r\n]/g, '_').slice(0, 80) || `email-${mail?.emailId || ''}`
  return `${base}.eml`
}
```

- [x] **Step 3: 加前端文案**

`mail-vue/src/i18n/zh.js`：
```js
exportEml: '导出为 .eml',
exportFailed: '导出失败',
```
`mail-vue/src/i18n/en.js`：
```js
exportEml: 'Export as .eml',
exportFailed: 'Export failed',
```

- [x] **Step 4: 构建前端**

Run:
```bash
cd mail-vue && pnpm install && pnpm build
```
Expected: 构建成功，产物输出到 `mail-worker/dist`。

- [x] **Step 5: Commit**

```bash
git add mail-vue/src/views/content/index.vue mail-vue/src/i18n/zh.js mail-vue/src/i18n/en.js
git commit -m "feat: add .eml export button to mail detail"
```

---

### Task 6: 端到端验证

**Files:** 无新增。

- [x] **Step 1: 起本地服务**

```bash
cd mail-worker && pnpm exec wrangler dev --config wrangler-dev.toml --port 8787
```
初始化：`curl http://127.0.0.1:8787/api/init/<jwt_secret>`（值见 `.dev.vars`）。

- [x] **Step 2: 准备一封含附件/内嵌图的邮件**

用本地 D1 插入一条 `email` 记录和一条 `attachments` 记录，附件对象放到本地 R2/KV 存储；或者调用站内发信接口生成数据。

- [x] **Step 3: 验证 JWT 接口**

```bash
curl -s -D - -H "Authorization: <token>" "http://127.0.0.1:8787/api/email/export?emailId=1" -o /tmp/out.eml
python - <<'PY'
import email, pathlib
msg = email.message_from_bytes(pathlib.Path('/tmp/out.eml').read_bytes())
print(msg['From'], msg['To'], msg['Subject'], msg['Date'], msg['Message-ID'])
print([p.get_content_type() for p in msg.walk()])
PY
```
Expected：头字段完整；`multipart/mixed` → `multipart/related` → `multipart/alternative`；附件能解出。

- [x] **Step 4: 验证 public 接口与越权**

```bash
curl -s -X POST -H "Authorization: <public-token>" -H "Content-Type: application/json" \
  -d '{"emailId":1}' http://127.0.0.1:8787/api/public/exportEmail -o /tmp/out2.eml
```
用非管理员用户 A 的 JWT 导出用户 B 的 `emailId`，Expected：返回 `code=403` 且不产生邮件内容。

- [x] **Step 5: 浏览器验证**

启动 `mail-vue` 开发服务器，登录 → 打开邮件详情 → 点击下载图标 → 确认浏览器下载 `.eml`，用 Thunderbird/Outlook 打开，检查正文、内嵌图和附件。

- [x] **Step 6: Commit（如有验证脚本/文档调整）**

```bash
git status
```
只提交属于自己的改动，不提交 `.dev.vars`、本地 D1/R2 状态。

---

## Verification Record (2026-12-02)

- `mail-worker`: `pnpm test:unit` → 3 files / 10 tests passed（MIME 头、CRLF、越权、管理员、空正文、CID 改写）。
- `mail-vue`: `pnpm build` 成功，产物输出到 `mail-worker/dist`。
- 本地 Worker 初始化后：
  - `GET /api/email/export?emailId=1`（管理员 JWT）→ 200，1793 字节。
  - `POST /api/public/exportEmail`（public token）→ 200，1793 字节。
  - 普通用户导出他人邮件 → `{"code":403,"message":"No permission to export this email"}`。
- Python `email` 模块解析导出文件：`multipart/related` → `multipart/alternative` → `text/plain` + `text/html`；内嵌图 `test.png` 的 `Content-ID: <inline-test@jxx>`，70 字节；`data:` 图片转成新的 CID part；附件字节可还原。
- 浏览器实测：邮件详情页点击下载图标 → `GET /api/email/export?emailId=1` 200；生成 Blob 类型 `message/rfc822`、大小 1793；下载文件名 `测试 .eml 导出.eml`。

