# jxx-mail API 接口文档

> 本文档对应当前仓库代码，基于 Cloud Mail 二次开发。  
> 原版基础接口参考 Cloud Mail 文档，本项目的 `.eml` 导出、邮件模板、通讯录、AI 翻译、开放 API 等新增接口在本文档中完整列出。  
> 最后更新：2026-12-03

## 目录

- [1. 基础约定](#1-基础约定)
- [2. 登录与当前用户](#2-登录与当前用户)
- [3. 邮件](#3-邮件)
- [4. 邮箱地址](#4-邮箱地址)
- [5. 星标](#5-星标)
- [6. 通讯录](#6-通讯录)
- [7. 邮件模板](#7-邮件模板)
- [8. 邮件翻译](#8-邮件翻译)
- [9. 网站设置](#9-网站设置)
- [10. 管理后台](#10-管理后台)
- [11. 开放 API](#11-开放-api)
- [12. 部署、回调与集成接口](#12-部署回调与集成接口)
- [13. 权限对照表](#13-权限对照表)
- [14. 枚举值](#14-枚举值)

---

## 1. 基础约定

### 1.1 Base URL

所有接口都在站点域名下的 `/api` 路径：

```text
https://<你的域名>/api
```

本地开发默认：

```text
http://127.0.0.1:8787/api
```

### 1.2 请求格式

- 大部分接口使用 JSON：`Content-Type: application/json`
- GET 和 DELETE 接口的参数通常放在 URL query 中
- 日期时间使用字符串，格式为 `YYYY-MM-DD HH:mm:ss`，数据库中的时间为 UTC
- 文件上传使用 Base64 字符串放在 JSON 字段中，不是 `multipart/form-data`

### 1.3 鉴权

登录接口返回一个身份令牌：

```http
Authorization: <token>
```

注意：**不要加 `Bearer` 前缀**，直接填 token。

- 令牌默认有效期 30 天
- 同一用户会保留最近约 10 个有效登录会话，超出后旧会话会被淘汰
- 调用 `DELETE /api/logout` 只会让当前 token 失效
- 管理员账号不受权限列表限制

开放 API（`/api/public/*`）使用另一种 token：

```http
Authorization: <publicToken>
```

publicToken 通过 `POST /api/public/genToken` 获取，同一个站点只保留最新生成的一个。

### 1.4 统一返回格式

成功：

```json
{
  "code": 200,
  "message": "success",
  "data": {}
}
```

失败：

```json
{
  "code": 403,
  "message": "无权限"
}
```

失败时没有 `data` 字段。

### 1.5 常见错误码

| code | 含义 |
| --- | --- |
| 200 | 成功 |
| 401 | 未登录、token 过期或开放 API token 错误 |
| 403 | 已登录但没有对应权限 |
| 400 | 参数不合法 |
| 500 | 服务端异常 |
| 501 | 业务异常（BizError 默认值） |
| 502 | KV / D1 未绑定，或数据库未升级 |

### 1.6 分页与游标

项目里有两类分页：

- **页码分页**：`num` + `size`，用于用户列表、开放 API 邮件列表
- **游标分页**：`emailId` / `accountId` + `size`，用于邮件列表、邮箱列表

游标分页第一次不传游标，后续把上一页最后一条的 id 传进来。

### 1.7 常用枚举

#### 邮件类型 `type`

| 值 | 含义 |
| --- | --- |
| 0 | 收件 |
| 1 | 发件 |

#### 邮件状态 `status`

| 值 | 含义 |
| --- | --- |
| 0 | 收件成功 |
| 1 | 已发送 |
| 2 | 已送达 |
| 3 | 退信 |
| 4 | 投诉 |
| 5 | 延迟 |
| 6 | 保存中 |
| 7 | 无人收件 |
| 8 | 发送失败 |

#### 未读状态 `unread`

| 值 | 含义 |
| --- | --- |
| 0 | 未读 |
| 1 | 已读 |

#### 用户状态 `status`

| 值 | 含义 |
| --- | --- |
| 0 | 正常 |
| 1 | 禁用 |

#### 删除标记 `isDel`

| 值 | 含义 |
| --- | --- |
| 0 | 正常 |
| 1 | 已删除 |

---

## 2. 登录与当前用户

### 2.1 登录

```http
POST /api/login
```

请求参数：

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| email | string | 是 | 完整邮箱地址 |
| password | string | 是 | 密码 |
| token | string | 否 | 人机验证 token；后台开启登录验证时必填 |

请求示例：

```bash
curl -X POST "https://example.com/api/login" \
  -H "Content-Type: application/json" \
  -d '{"email":"admin@example.com","password":"password"}'
```

返回示例：

```json
{
  "code": 200,
  "message": "success",
  "data": {
    "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."
  }
}
```

### 2.2 注册

```http
POST /api/register
```

请求参数：

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| email | string | 是 | 完整邮箱地址，域名必须在系统配置的域名列表中 |
| password | string | 是 | 密码，6–30 位 |
| token | string | 否 | 人机验证 token |
| code | string | 否 | 注册码；后台开启注册码时必填 |

返回示例：

```json
{
  "code": 200,
  "message": "success",
  "data": {
    "regVerifyOpen": false
  }
}
```

`regVerifyOpen` 表示下一次注册是否需要人机验证。

### 2.3 退出登录

```http
DELETE /api/logout
```

请求头：`Authorization: <token>`

返回：

```json
{"code":200,"message":"success","data":null}
```

### 2.4 当前用户信息

```http
GET /api/my/loginUserInfo
```

返回字段：

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| userId | integer | 用户 id |
| email | string | 用户邮箱 |
| name | string | 用户名 |
| type | integer | 权限身份 id，管理员为 0 |
| sendCount | integer | 已发件次数 |
| permKeys | string[] | 权限 key 列表，管理员为 `["*"]` |
| account | object | 默认邮箱账号 |
| role | object | 权限身份信息 |

返回示例：

```json
{
  "code": 200,
  "message": "success",
  "data": {
    "userId": 1,
    "email": "admin@example.com",
    "name": "admin",
    "type": 0,
    "sendCount": 0,
    "permKeys": ["*"],
    "account": {
      "accountId": 1,
      "email": "admin@example.com",
      "name": "admin"
    },
    "role": {
      "name": "admin",
      "sendCount": 0,
      "sendType": "count",
      "accountCount": 0
    }
  }
}
```

### 2.5 修改密码

```http
PUT /api/my/resetPassword
```

请求参数：

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| password | string | 是 | 新密码，至少 6 位 |

修改成功后，当前用户除当前会话外的其他登录会话会失效。

### 2.6 注销当前账号

```http
DELETE /api/my/delete
```

需要权限：`my:delete`

默认标记删除；系统开启「同步删除」时会物理删除账号及关联数据。

---

## 3. 邮件

### 3.1 邮件列表

```http
GET /api/email/list
```

需要登录。查询当前用户某个邮箱账号下的邮件，使用 `emailId` 游标分页。

请求参数：

| 参数 | 类型 | 必填 | 默认值 | 说明 |
| --- | --- | --- | --- | --- |
| accountId | integer | 是 | - | 邮箱账号 id |
| type | integer | 否 | 0 | 0 收件，1 发件 |
| emailId | integer | 否 | 0 | 游标邮件 id；`timeSort=0` 查更早的，`timeSort=1` 查更晚的 |
| size | integer | 否 | 10 | 每页数量，最大 50 |
| timeSort | integer | 否 | 0 | 0 最新优先，1 最旧优先 |
| allReceive | integer | 否 | 账号设置 | 1 查询该用户全部邮箱，0 只查当前邮箱 |
| full | integer | 否 | 1 | 1 返回正文和附件；0 只返回摘要 |
| text | string | 否 | - | 搜索关键词 |
| searchType | string | 否 | - | `subject`、`content`、`sender`、`senderAddress`、`recipientAddress` |
| startDate | string | 否 | - | 开始时间，`YYYY-MM-DD HH:mm:ss` |
| endDate | string | 否 | - | 结束时间，`YYYY-MM-DD HH:mm:ss` |

返回字段：

| 字段 | 说明 |
| --- | --- |
| total | 当前条件下的总数量 |
| latestEmail | 最新一封邮件的 `{emailId, accountId, userId}`，用于增量轮询 |
| list | 邮件数组 |

`full=1` 时每封邮件包含：

| 字段 | 说明 |
| --- | --- |
| emailId | 邮件 id |
| sendEmail | 发件人邮箱 |
| name | 发件人名字 |
| senderEmail | 原始发件人地址 |
| accountId | 邮箱账号 id |
| userId | 所属用户 id |
| subject | 主题 |
| code | 自动识别的验证码 |
| text | 纯文本正文 |
| content | HTML 正文 |
| cc / bcc | 抄送 / 密送 |
| recipient | 收件人原始字段 |
| toEmail / toName | 收件邮箱 / 收件人名字 |
| type | 0 收件，1 发件 |
| status | 邮件状态，见枚举 |
| unread | 0 未读，1 已读 |
| isDel | 0 正常，1 已删除 |
| isStar | 0 未星标，1 已星标 |
| createTime | 接收或发送时间（UTC） |
| attList | 附件数组，元素包含 `attId`、`filename`、`mimeType`、`size` |

`full=0` 时返回摘要字段，并额外返回 `listText`，不返回完整 `content`。

请求示例：

```bash
curl "https://example.com/api/email/list?accountId=1&type=0&size=10&full=1" \
  -H "Authorization: YOUR_TOKEN"
```

返回示例：

```json
{
  "code": 200,
  "message": "success",
  "data": {
    "total": 1,
    "latestEmail": {
      "emailId": 999,
      "accountId": 1,
      "userId": 1
    },
    "list": [
      {
        "emailId": 999,
        "sendEmail": "hello@example.com",
        "name": "hello",
        "subject": "Hello",
        "content": "<div>Hello</div>",
        "text": "Hello",
        "type": 0,
        "status": 0,
        "unread": 0,
        "isDel": 0,
        "isStar": 0,
        "createTime": "2026-01-01 00:00:00",
        "attList": []
      }
    ]
  }
}
```

> 没有单独的「单封邮件详情」接口。打开邮件详情时，前端直接使用列表返回的完整对象；需要单封时用 `emailId` 配合列表查询。

### 3.2 增量拉取新邮件

```http
GET /api/email/latest
```

请求参数：

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| emailId | integer | 是 | 当前已知的最新邮件 id |
| accountId | integer | 是 | 邮箱账号 id |
| allReceive | integer | 否 | 1 查询全部邮箱，0 只查当前邮箱 |

返回：邮件数组，最多 50 封，包含正文和附件。

### 3.3 发送邮件

```http
POST /api/email/send
```

需要权限：`email:send`

请求参数：

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| accountId | integer | 是 | 发件邮箱账号 id |
| receiveEmail | string[] | 是 | 收件人邮箱数组 |
| subject | string | 是 | 主题 |
| content | string | 是 | HTML 正文 |
| text | string | 否 | 纯文本正文 |
| name | string | 否 | 发件人名字，不填自动取邮箱前缀 |
| ccEmail | string[] | 否 | 抄送 |
| bccEmail | string[] | 否 | 密送 |
| sendType | string | 否 | 空字符串新邮件；`reply` 回复；`forward` 转发 |
| emailId | integer | 否 | 原邮件 id；`sendType=reply` 时必填 |
| manyType | string | 否 | `divide` 表示分开发送，每个收件人一条记录 |
| attachments | object[] | 否 | 附件数组，最多 10 个 |

附件对象：

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| filename | string | 是 | 文件名 |
| content | string | 是 | Base64 文件内容 |
| contentType | string | 否 | MIME 类型，默认 `application/octet-stream` |
| size | integer | 否 | 文件大小 |

正文中的内嵌图片最多 10 张。站外收件人总数（含抄送、密送）最多 50 个。

返回：

- 普通发送：邮件数组
- `manyType=divide`：`{ emails, failedRecipients, error }`

邮件对象字段与 `email/list` 中的邮件对象一致。

请求示例：

```bash
curl -X POST "https://example.com/api/email/send" \
  -H "Authorization: YOUR_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "accountId": 1,
    "receiveEmail": ["hello@example.com"],
    "subject": "Hello",
    "content": "<div>Hello</div>",
    "text": "Hello",
    "attachments": [
      {
        "filename": "file.txt",
        "contentType": "text/plain",
        "content": "SGVsbG8="
      }
    ]
  }'
```

### 3.4 标记已读

```http
PUT /api/email/read
```

请求参数：

```json
{
  "emailIds": [1, 2, 3]
}
```

`emailIds` 是数字数组，不是逗号字符串。

### 3.5 删除邮件

```http
DELETE /api/email/delete?emailIds=1,2
```

需要权限：`email:delete`

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| emailIds | string | 是 | 邮件 id，多个用英文逗号分隔 |

默认标记删除；系统开启「同步删除」时物理删除。

### 3.6 附件列表

```http
GET /api/email/attList?emailId=1
```

返回当前用户该邮件下的普通附件（不包含正文内嵌图片）：

```json
{
  "code": 200,
  "message": "success",
  "data": [
    {
      "attId": 1,
      "userId": 1,
      "emailId": 1,
      "accountId": 1,
      "key": "attachments/xxx.txt",
      "filename": "file.txt",
      "mimeType": "text/plain",
      "size": 1024,
      "type": 0,
      "contentId": null,
      "createTime": "2026-01-01 00:00:00"
    }
  ]
}
```

### 3.7 导出 `.eml`

```http
GET /api/email/export?emailId=1
```

需要登录；只能导出自己的邮件，管理员可以导出全部。

成功时**不是 JSON**，而是文件流：

```http
Content-Type: message/rfc822; charset=utf-8
Content-Disposition: attachment; filename="....eml"
Cache-Control: private, no-store
```

导出内容包含邮件头、HTML/纯文本正文、内嵌 CID 图片和附件，可以用 Outlook、Thunderbird 等客户端打开。

浏览器或 axios 调用时要把响应按二进制处理，例如：

```js
const res = await axios.get('/api/email/export', {
  params: { emailId: 1 },
  headers: { Authorization: token },
  responseType: 'blob'
})
```

失败时仍返回统一 JSON 错误格式。

---

## 4. 邮箱地址

### 4.1 邮箱列表

```http
GET /api/account/list
```

需要权限：`account:query`

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| accountId | integer | 否 | 游标邮箱 id |
| lastSort | integer | 否 | 游标排序值 |
| size | integer | 否 | 每页数量，最大 30 |

返回数组，元素字段：

| 字段 | 说明 |
| --- | --- |
| accountId | 邮箱账号 id |
| email | 邮箱地址 |
| name | 邮箱名称 |
| userId | 所属用户 id |
| allReceive | 是否全部收取，0 否 1 是 |
| sort | 排序值，越大越靠前 |
| isDel | 是否删除 |
| createTime | 创建时间 |

### 4.2 添加邮箱

```http
POST /api/account/add
```

需要权限：`account:add`

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| email | string | 是 | 完整邮箱地址，域名必须在系统域名列表内 |
| token | string | 否 | 人机验证 token |

补充：后台必须同时开启「允许多邮箱」和「允许添加邮箱」，否则接口会返回“添加邮箱已关闭”。

返回新邮箱对象，并额外包含 `addVerifyOpen` 表示下次添加是否需要验证。

### 4.3 修改邮箱名称

```http
PUT /api/account/setName
```

```json
{"accountId": 2, "name": "工作邮箱"}
```

名称最长 30 个字符。

### 4.4 设置全部收取

```http
PUT /api/account/setAllReceive
```

```json
{"accountId": 2}
```

切换该邮箱的「全部收取」开关；同一个用户只会有一个邮箱处于全部收取状态。

### 4.5 设为置顶

```http
PUT /api/account/setAsTop
```

```json
{"accountId": 2}
```

### 4.6 删除邮箱

```http
DELETE /api/account/delete?accountId=2
```

需要权限：`account:delete`

不能删除登录主邮箱。默认标记删除；同步删除开启时物理删除。

---

## 5. 星标

### 5.1 星标邮件列表

```http
GET /api/star/list
```

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| emailId | integer | 否 | 游标邮件 id |
| size | integer | 否 | 每页数量，建议 50 |
| full | integer | 否 | 1 返回正文和附件，0 只返回摘要 |

返回：

```json
{
  "code": 200,
  "message": "success",
  "data": {
    "list": []
  }
}
```

### 5.2 添加星标

```http
POST /api/star/add
```

```json
{"emailId": 1}
```

### 5.3 取消星标

```http
DELETE /api/star/cancel?emailId=1
```

---

## 6. 通讯录

### 6.1 通讯录列表

```http
GET /api/contact/list
```

返回当前用户的全部联系人，按姓名、邮箱升序：

```json
{
  "code": 200,
  "message": "success",
  "data": [
    {
      "contactId": 1,
      "userId": 1,
      "name": "张三",
      "email": "zhangsan@example.com",
      "createTime": "2026-01-01 00:00:00",
      "updateTime": "2026-01-01 00:00:00"
    }
  ]
}
```

### 6.2 新建 / 修改联系人

```http
POST /api/contact/save
```

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| contactId | integer | 否 | 传了表示修改，不传表示新建 |
| name | string | 否 | 姓名，最长 100 个字符 |
| email | string | 是 | 邮箱地址 |

同一个用户下邮箱不能重复（不区分大小写）。

返回：

```json
{"code":200,"message":"success","data":{"contactId":1}}
```

### 6.3 删除联系人

```http
DELETE /api/contact/delete?contactId=1
```

---

## 7. 邮件模板

### 7.1 模板列表

```http
GET /api/template/list
```

返回当前用户的模板摘要：

```json
{
  "code": 200,
  "message": "success",
  "data": [
    {
      "templateId": 1,
      "name": "常用回复",
      "subject": "Re: Hello",
      "createTime": "2026-01-01 00:00:00",
      "updateTime": "2026-01-01 00:00:00",
      "attCount": 1
    }
  ]
}
```

### 7.2 模板详情

```http
GET /api/template/detail?templateId=1
```

返回模板完整内容，附件以 Base64 返回：

```json
{
  "code": 200,
  "message": "success",
  "data": {
    "templateId": 1,
    "userId": 1,
    "name": "常用回复",
    "subject": "Re: Hello",
    "content": "<div>Hello</div>",
    "text": "Hello",
    "attachments": [
      {
        "attId": 1,
        "filename": "file.txt",
        "size": 5,
        "contentType": "text/plain",
        "content": "SGVsbG8="
      }
    ]
  }
}
```

### 7.3 新建 / 更新模板

```http
POST /api/template/save
```

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| templateId | integer | 否 | 传了表示更新，不传表示新建 |
| name | string | 是 | 模板名称，最长 50 个字符 |
| subject | string | 否 | 主题 |
| content | string | 否 | HTML 正文 |
| text | string | 否 | 纯文本正文 |
| attachments | object[] | 否 | 附件数组 |

限制：

- 附件最多 10 个
- 附件合计不超过 100MB
- `content + text` 按 UTF-8 字节数不超过 1.9MB

附件对象：

```json
{
  "filename": "file.txt",
  "contentType": "text/plain",
  "content": "SGVsbG8="
}
```

返回：

```json
{"code":200,"message":"success","data":{"templateId":1}}
```

### 7.4 重命名模板

```http
POST /api/template/rename
```

```json
{"templateId": 1, "name": "新名称"}
```

### 7.5 删除模板

```http
DELETE /api/template/delete?templateId=1
```

会同时删除模板附件在 R2/KV/S3 中的文件。

---

## 8. 邮件翻译

翻译使用后台配置的 OpenAI 兼容接口。翻译只替换邮件正文文本节点，保留 HTML 标签、样式、图片和链接。

### 8.1 获取翻译配置

```http
GET /api/email/translate/config
```

返回：

```json
{
  "code": 200,
  "message": "success",
  "data": {
    "enabled": true,
    "models": ["deepseek-chat", "deepseek-reasoner"],
    "defaultModel": "deepseek-chat",
    "target": "zh"
  }
}
```

| 字段 | 说明 |
| --- | --- |
| enabled | 是否已启用并配置完成 |
| models | 可用模型列表 |
| defaultModel | 默认模型 |
| target | 默认目标语言 |

### 8.2 翻译邮件

```http
POST /api/email/translate
```

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| emailId | integer | 是 | 邮件 id |
| model | string | 否 | 模型；不传使用默认模型 |
| targetLang | string | 否 | 目标语言代码，不传使用默认语言 |

支持的目标语言：

```text
zh, zh-TW, en, ja, ko, fr, de, es, ru, pt, it, ar
```

限制：

- 只能翻译自己的邮件，管理员可以翻译全部邮件
- 邮件正文纯文本合计不能超过 20000 个字符
- 只翻译可见文本节点，跳过 `script`、`style`、`code`、`pre` 等标签
- 翻译结果缓存 3 天，key 为 `邮件 id + 目标语言 + 模型`

返回：

```json
{
  "code": 200,
  "message": "success",
  "data": {
    "html": "<div>你好</div>",
    "model": "deepseek-chat",
    "targetLang": "zh",
    "cached": false
  }
}
```

| 字段 | 说明 |
| --- | --- |
| html | 翻译后的 HTML |
| model | 实际使用的模型 |
| targetLang | 实际目标语言 |
| cached | 是否命中 KV 缓存 |

翻译结果缓存 3 天，key 为 `邮件 id + 目标语言 + 模型`。

### 8.3 读取翻译服务模型

```http
POST /api/setting/translateModels
```

需要权限：`setting:set`

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| baseUrl | string | 否 | 不传使用后台已保存的 Base URL |
| apiKey | string | 否 | 不传或传掩码时使用后台已保存的 Key |

返回：

```json
{"code":200,"message":"success","data":{"models":["deepseek-chat","deepseek-reasoner"]}}
```

---

## 9. 网站设置

### 9.1 前台网站配置

```http
GET /api/setting/websiteConfig
```

无需登录。如果后台开启「隐藏登录域名」且请求没有 token，`domainList` 会返回空数组。

返回常用字段：

| 字段 | 说明 |
| --- | --- |
| register | 是否开放注册，0 开 1 关 |
| title | 站点标题 |
| manyEmail | 是否允许多邮箱，0 开 1 关 |
| addEmail | 是否允许添加邮箱，0 开 1 关 |
| autoRefresh | 自动刷新，1 关 2 开 |
| addEmailVerify / registerVerify / loginVerify | 验证方式：0 始终，1 关闭，2 按次数 |
| send | 是否允许发件，0 开 1 关 |
| r2Domain | 附件访问域名 |
| siteKey | Turnstile Site Key |
| background | 登录背景 |
| loginOpacity | 登录框透明度 |
| domainList | 可用邮箱域名，带 `@` 前缀 |
| regKey | 注册码模式，0 必须 1 关闭 2 可选 |
| notice* | 公告相关配置 |
| linuxdoClientId / githubClientId / googleClientId | OAuth 客户端 id |
| linuxdoSwitch / githubSwitch / googleSwitch | OAuth 开关，0 开 1 关 |
| minEmailPrefix | 邮箱前缀最小长度 |

### 9.2 读取完整设置

```http
GET /api/setting/query
```

需要权限：`setting:query`

返回 `setting` 表的全部字段，并对以下敏感字段做掩码：

- `secretKey`
- `resendTokens`
- `s3AccessKey`
- `s3SecretKey`
- `tgBotToken`
- `translateApiKey`

同时额外返回：

| 字段 | 说明 |
| --- | --- |
| hasR2 | 是否绑定了 R2 |
| hasCfEmail | 是否绑定了 Cloudflare Email Sending |
| storageType | `R2`、`S3` 或 `KV` |
| regVerifyOpen / addVerifyOpen / loginVerifyOpen | 当前 IP 是否已触发人机验证 |

### 9.3 保存设置

```http
PUT /api/setting/set
```

需要权限：`setting:set`

请求体可以包含 `setting` 表的任意字段。常用字段：

| 字段 | 说明 |
| --- | --- |
| register | 0 开放注册，1 关闭 |
| title | 站点标题 |
| manyEmail / addEmail | 0 开 1 关 |
| send | 0 开发件 1 关 |
| autoRefresh | 1 关 2 开 |
| syncDelete | 0 开启同步删除，1 关闭 |
| autoCleanDays | 自动清理天数，0 关闭 |
| autoCleanExclude | 不清理的用户邮箱，逗号分隔 |
| blackSubject / blackContent / blackFrom | 黑名单规则 |
| resendTokens | 对象：`{"example.com":"re_xxx"}`，空字符串会删除该域名 token |
| translateEnabled | **0 启用，1 关闭** |
| translateBaseUrl | OpenAI 兼容 Base URL |
| translateApiKey | API Key；空值或包含 `******` 时保留原值 |
| translateModel | 默认模型 |
| translateModels | 模型数组 |
| translateTarget | 默认目标语言 |

敏感字段传空值或掩码值时，后端会保留原值，不会把 Key 清空。

### 9.4 设置登录背景

```http
PUT /api/setting/setBackground
```

```json
{"background": "data:image/png;base64,..."}
```

也可以传一个 http(s) 图片地址。返回实际保存的地址或对象 key。

### 9.5 删除登录背景

```http
DELETE /api/setting/deleteBackground
```

### 9.6 设置黑名单

```http
PUT /api/setting/setBlacklist
```

```json
{
  "blackSubject": "广告",
  "blackContent": "退订",
  "blackFrom": "spam.com"
}
```

返回更新后的完整设置（掩码后的 `setting/query` 结果）。

---

## 10. 管理后台

以下接口都需要登录，并且需要对应权限；管理员账号可以直接调用。

### 10.1 用户管理

#### 用户列表

```http
GET /api/user/list
```

需要权限：`user:query`

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| num | integer | 否 | 页码，默认 1 |
| size | integer | 否 | 每页数量，默认 50，最大 50 |
| email | string | 否 | 邮箱前缀模糊匹配 |
| timeSort | integer | 否 | 0 最新，1 最旧 |
| status | integer | 否 | 0 正常，1 禁用；传 0/1 时只返回未删除用户 |
| isDel | integer | 否 | 传 1 查已删除用户；不传或 0 不按删除状态过滤 |

返回 `{ total, list }`。列表元素包含用户字段、注册/活跃 IP、系统/浏览器、收发邮件数、邮箱数、第三方登录信息和 `sendAction`。

#### 添加用户

```http
POST /api/user/add
```

需要权限：`user:add`

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| email | string | 是 | 完整邮箱 |
| password | string | 是 | 至少 6 位 |
| type | integer | 否 | 权限身份 id，不传使用默认身份 |

#### 修改用户密码

```http
PUT /api/user/setPwd
```

需要权限：`user:set-pwd`

```json
{"userId": 1, "password": "newpassword"}
```

#### 启用 / 禁用用户

```http
PUT /api/user/setStatus
```

需要权限：`user:set-status`

```json
{"userId": 1, "status": 1}
```

禁用后该用户所有登录会话失效。

#### 修改用户权限身份

```http
PUT /api/user/setType
```

需要权限：`user:set-type`

```json
{"userId": 1, "type": 2}
```

#### 重置发件次数

```http
PUT /api/user/resetSendCount
```

需要权限：`user:reset-send`

```json
{"userId": 1}
```

#### 恢复用户

```http
PUT /api/user/restore
```

需要权限：`user:set-status`

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| userId | integer | 是 | 用户 id |
| type | boolean/integer | 否 | 传 1/true 时同时恢复该用户的邮箱和邮件 |

#### 删除用户

```http
DELETE /api/user/delete?userIds=1,2
```

需要权限：`user:delete`

物理删除用户、邮箱、邮件、星标和 OAuth 绑定，不可恢复。

#### 查看用户邮箱

```http
GET /api/user/allAccount
```

需要权限：`user:query`

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| userId | integer | 是 | 用户 id |
| num | integer | 否 | 页码 |
| size | integer | 否 | 每页数量，最大 30 |

返回 `{ list, total }`。

#### 删除用户邮箱

```http
DELETE /api/user/deleteAccount?accountId=1
```

需要权限：`user:delete`

物理删除该邮箱及其邮件。

### 10.2 全部邮件

#### 全部邮件列表

```http
GET /api/allEmail/list
```

需要权限：`all-email:query`

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| emailId | integer | 否 | 游标邮件 id |
| size | integer | 否 | 每页数量，默认 10，最大 50 |
| timeSort | integer | 否 | 0 最新，1 最旧 |
| type | string | 否 | `all`、`receive`、`send`、`delete`、`noone`，默认 `receive` |
| name | string | 否 | 发件人名字前缀 |
| subject | string | 否 | 主题前缀 |
| userEmail | string | 否 | 所属用户邮箱前缀 |
| accountEmail | string | 否 | 发件人或收件人邮箱前缀 |
| text | string | 否 | 搜索关键词 |
| searchType | string | 否 | `subject`、`sender`、`senderAddress`、`user`、`account` |
| startDate / endDate | string | 否 | 时间范围 |
| full | integer | 否 | 1 返回正文和附件，0 摘要 |

返回 `{ total, latestEmail, list }`，列表额外包含 `userEmail`。

#### 增量拉取全部邮件

```http
GET /api/allEmail/latest?emailId=1
```

需要权限：`all-email:query`

返回最多 50 封新收件。

#### 删除单封/多封

```http
DELETE /api/allEmail/delete?emailIds=1,2
```

需要权限：`all-email:delete`

物理删除邮件及附件、星标。

#### 按条件批量删除

```http
DELETE /api/allEmail/batchDelete
```

需要权限：`all-email:delete`

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| sendName | string | 否 | 发件人名字 |
| sendEmail | string | 否 | 发件人邮箱 |
| toEmail | string | 否 | 收件人邮箱 |
| subject | string | 否 | 主题 |
| startTime / endTime | string | 否 | 时间范围，必须同时传 |
| type | string | 否 | `equal` 精确、`left` 前缀、`include` 包含 |

至少提供一个条件，否则接口直接返回成功但不删除任何数据。

### 10.3 角色权限

#### 角色列表

```http
GET /api/role/list
```

需要权限：`role:query`

返回角色数组，包含 `permIds`、`banEmail`、`availDomain` 等。

#### 可选角色

```http
GET /api/role/selectUse
```

返回 `[{ roleId, name, isDefault }]`，用于用户/注册码选择身份。

#### 权限树

```http
GET /api/role/tree
```

需要权限：`role:query`

返回权限树，节点包含 `permId`、`name`、`permKey`、`pid`、`type`、`sort`、`children`。

#### 添加角色

```http
POST /api/role/add
```

需要权限：`role:add`

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| name | string | 是 | 角色名 |
| description | string | 否 | 描述 |
| permIds | integer[] | 是 | 权限 id 数组 |
| banEmail | string[] | 是 | 禁止收件的邮箱/域名/`*` |
| availDomain | string[] | 是 | 可用域名，空数组表示不限制 |
| sort | integer | 否 | 排序 |
| sendType | string | 否 | `count` 总量，`day` 每日 |
| sendCount | integer | 否 | 发件上限，0 不限 |
| accountCount | integer | 否 | 邮箱数量上限，0 不限 |

#### 修改角色

```http
PUT /api/role/set
```

需要权限：`role:set`

参数与添加相同，另外必须传 `roleId`。

#### 设置默认角色

```http
PUT /api/role/setDefault
```

需要权限：`role:set`

```json
{"roleId": 1}
```

#### 删除角色

```http
DELETE /api/role/delete?roleId=1
```

需要权限：`role:delete`

默认角色不能删除；删除后该角色下的用户会转到默认角色。

### 10.4 注册码

#### 注册码列表

```http
GET /api/regKey/list?code=Ab12
```

需要权限：`reg-key:query`

返回数组，字段：`regKeyId`、`code`、`count`、`roleId`、`roleName`、`userId`、`expireTime`、`createTime`。已过期的 `expireTime` 返回 `null`。

#### 添加注册码

```http
POST /api/regKey/add
```

需要权限：`reg-key:add`

```json
{
  "code": "Ab12Cd34",
  "roleId": 1,
  "count": 10,
  "expireTime": "2099-12-30"
}
```

#### 使用记录

```http
GET /api/regKey/history?regKeyId=1
```

需要权限：`reg-key:query`

返回使用该注册码注册的用户：

```json
[{"email":"user@example.com","createTime":"2026-01-01 00:00:00"}]
```

#### 删除注册码

```http
DELETE /api/regKey/delete?regKeyIds=1,2
```

需要权限：`reg-key:delete`

#### 清理无效注册码

```http
DELETE /api/regKey/clearNotUse
```

需要权限：`reg-key:delete`

删除已用完或已过期的注册码。

### 10.5 数据统计

```http
GET /api/analysis/echarts?timeZone=Asia/Shanghai
```

需要权限：`analysis:query`

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| timeZone | string | 否 | IANA 时区，默认 UTC |

返回：

```json
{
  "numberCount": {
    "receiveTotal": 10,
    "sendTotal": 2,
    "delReceiveTotal": 0,
    "delSendTotal": 0,
    "normalReceiveTotal": 10,
    "normalSendTotal": 2,
    "userTotal": 3,
    "normalUserTotal": 3,
    "delUserTotal": 0,
    "accountTotal": 4,
    "normalAccountTotal": 4,
    "delAccountTotal": 0
  },
  "userDayCount": [{"date":"2026-01-01","total":1}],
  "receiveRatio": {
    "nameRatio": [{"name":"GitHub","total":5}]
  },
  "emailDayCount": {
    "receiveDayCount": [{"date":"2026-01-01","total":10}],
    "sendDayCount": [{"date":"2026-01-01","total":2}]
  },
  "daySendTotal": 2
}
```

`*DayCount` 固定返回最近 15 天（不含今天），没有数据的日期会补 0。

---

## 11. 开放 API

开放 API 使用独立 token，不走用户 JWT。

### 11.1 生成开放 API Token

```http
POST /api/public/genToken
```

无需登录，但需要管理员邮箱和密码。

```json
{
  "email": "admin@example.com",
  "password": "password"
}
```

返回：

```json
{"code":200,"message":"success","data":{"token":"550e8400-e29b-41d4-a716-446655440000"}}
```

生成新 token 后，旧 token 会失效。

后续请求：

```http
Authorization: <publicToken>
Content-Type: application/json
```

### 11.2 查询邮件

```http
POST /api/public/emailList
```

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| toEmail | string | 否 | 收件人，`LIKE` 匹配 |
| sendEmail | string | 否 | 发件人，`LIKE` 匹配 |
| sendName | string | 否 | 发件人名字，`LIKE` 匹配 |
| subject | string | 否 | 主题，`LIKE` 匹配 |
| content | string | 否 | 正文，`LIKE` 匹配 |
| type | integer | 否 | 0 收件，1 发件 |
| isDel | integer | 否 | 0 正常，1 已删除 |
| timeSort | string | 否 | `asc` 正序，其他按倒序 |
| num | integer | 否 | 页码，默认 1 |
| size | integer | 否 | 每页数量，默认 20 |

返回邮件数组，字段：

```text
emailId, sendEmail, sendName, subject, toEmail, toName,
type, createTime, content, text, isDel
```

不返回附件列表；需要完整 `.eml` 请用 `public/exportEmail`。

### 11.3 批量添加用户

```http
POST /api/public/addUser
```

```json
{
  "list": [
    {"email": "user1@example.com", "password": "password", "roleName": "普通用户"},
    {"email": "user2@example.com"}
  ]
}
```

- `password` 不传会自动生成随机密码
- `roleName` 不传使用默认角色
- 邮箱域名必须在系统域名列表内
- 已存在的邮箱会报错

### 11.4 导出 `.eml`

```http
POST /api/public/exportEmail
```

```json
{"emailId": 1}
```

返回 `message/rfc822` 文件流，规则与 `GET /api/email/export` 一致。

---

## 12. 部署、回调与集成接口

### 12.1 初始化数据库

```http
GET /api/init/:secret
```

`secret` 必须等于 Worker 环境变量 `jwt_secret`。

- 首次部署时创建表、默认角色、管理员账号
- 升级时重复执行，逐版本执行 `v3_7`、`v3_8`、`v3_9` 等迁移
- 成功返回纯文本 `success`，失败返回错误文本

这个接口只给部署使用，不要暴露给普通用户。

### 12.2 对象存储文件访问

```http
GET /api/oss/<key>
```

无需登录，根据对象存储（R2 / S3 / KV）返回文件流。用于邮件附件、背景图等公开资源。

### 12.3 Resend Webhook

```http
POST /api/webhooks
```

无需登录，用于接收 Resend 的邮件状态回调。

支持事件与状态映射：

| Resend 事件 | 邮件状态 |
| --- | --- |
| email.sent | 1 已发送 |
| email.delivered | 2 已送达 |
| email.bounced | 3 退信 |
| email.complained | 4 投诉 |
| email.delivery_delayed | 5 延迟 |
| email.failed | 8 失败 |

返回纯文本 `success`；未知邮件事件会记录日志并正常返回，避免 Resend 关闭 Webhook。

### 12.4 Telegram 邮件预览

```http
GET /api/telegram/getEmail/:token
```

无需登录，`token` 是系统生成的邮件预览 token。返回 HTML 页面，用于 Telegram 机器人消息里的「查看全文」。

### 12.5 OAuth 登录

```http
POST /api/oauth/linuxDo/login
POST /api/oauth/github/login
POST /api/oauth/google/login
```

请求参数：

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| code | string | 是 | OAuth 授权码 |
| redirectUri | string | 是 | 回调地址 |

返回：

```json
{
  "userInfo": {},
  "token": "jwt-token-or-null"
}
```

`token` 为 `null` 表示这个第三方账号还没有绑定本站邮箱，需要调用绑定接口。

### 12.6 OAuth 绑定邮箱

```http
PUT /api/oauth/bindUser
```

```json
{
  "email": "user@example.com",
  "oauthUserId": "123456",
  "code": "注册码，可选"
}
```

返回 `{ userInfo, token }`。

---

## 13. 权限对照表

| 权限 key | 可访问接口 |
| --- | --- |
| `email:send` | `POST /email/send` |
| `email:delete` | `DELETE /email/delete` |
| `account:query` | `GET /account/list` |
| `account:add` | `POST /account/add` |
| `account:delete` | `DELETE /account/delete` |
| `my:delete` | `DELETE /my/delete` |
| `user:query` | `GET /user/list`、`GET /user/allAccount` |
| `user:add` | `POST /user/add` |
| `user:set-pwd` | `PUT /user/setPwd` |
| `user:set-status` | `PUT /user/setStatus`、`PUT /user/restore` |
| `user:set-type` | `PUT /user/setType` |
| `user:reset-send` | `PUT /user/resetSendCount` |
| `user:delete` | `DELETE /user/delete`、`DELETE /user/deleteAccount` |
| `all-email:query` | `GET /allEmail/list`、`GET /allEmail/latest` |
| `all-email:delete` | `DELETE /allEmail/delete`、`DELETE /allEmail/batchDelete` |
| `role:query` | `GET /role/list`、`GET /role/tree` |
| `role:add` | `POST /role/add` |
| `role:set` | `PUT /role/set`、`PUT /role/setDefault` |
| `role:delete` | `DELETE /role/delete` |
| `reg-key:query` | `GET /regKey/list`、`GET /regKey/history` |
| `reg-key:add` | `POST /regKey/add` |
| `reg-key:delete` | `DELETE /regKey/delete`、`DELETE /regKey/clearNotUse` |
| `setting:query` | `GET /setting/query` |
| `setting:set` | `PUT /setting/set`、`PUT /setting/setBackground`、`DELETE /setting/deleteBackground`、`PUT /setting/setBlacklist`、`POST /setting/translateModels` |
| `analysis:query` | `GET /analysis/echarts` |

管理员账号（`admin` 环境变量对应的邮箱）自动拥有全部权限。

---

## 14. 枚举值

### 14.1 设置开关

项目里的开关含义并不完全统一，调用设置接口时注意：

| 字段 | 开启 | 关闭 |
| --- | --- | --- |
| register | 0 | 1 |
| receive | 0 | 1 |
| send | 0 | 1 |
| manyEmail | 0 | 1 |
| addEmail | 0 | 1 |
| syncDelete | 0 | 1 |
| noRecipient | 0 | 1 |
| aiCode | 0 | 1 |
| autoRefresh | 2 | 1 |
| translateEnabled | 0 | 1 |
| regKey | 0 必须，2 可选 | 1 关闭 |
| registerVerify / loginVerify / addEmailVerify | 0 始终验证 | 1 关闭，2 按次数 |

### 14.2 邮件状态

见 [1.7 常用枚举](#17-常用枚举)。

### 14.3 权限身份

- `type` 是角色 id
- 管理员固定为 `0`
- `sendType`：`count` 总量限制，`day` 每日限制
- `sendCount` / `accountCount` 为 `0` 表示不限制

---

## 15. 本次二开新增接口速查

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/api/email/export` | 导出 `.eml` |
| GET | `/api/template/list` | 模板列表 |
| GET | `/api/template/detail` | 模板详情 |
| POST | `/api/template/save` | 新建/更新模板 |
| POST | `/api/template/rename` | 重命名模板 |
| DELETE | `/api/template/delete` | 删除模板 |
| GET | `/api/contact/list` | 通讯录列表 |
| POST | `/api/contact/save` | 新建/修改联系人 |
| DELETE | `/api/contact/delete` | 删除联系人 |
| GET | `/api/email/translate/config` | 翻译配置 |
| POST | `/api/email/translate` | 翻译邮件正文 |
| POST | `/api/setting/translateModels` | 读取 OpenAI 兼容模型列表 |
| POST | `/api/public/exportEmail` | 开放 API 导出 `.eml` |

---

## 16. 快速开始

```bash
# 1. 登录拿 token
curl -X POST "https://example.com/api/login" \
  -H "Content-Type: application/json" \
  -d '{"email":"admin@example.com","password":"password"}'

# 2. 查询邮箱列表
curl "https://example.com/api/account/list?size=30" \
  -H "Authorization: YOUR_TOKEN"

# 3. 查询收件箱
curl "https://example.com/api/email/list?accountId=1&type=0&size=10&full=1" \
  -H "Authorization: YOUR_TOKEN"

# 4. 导出第一封邮件
curl -L "https://example.com/api/email/export?emailId=1" \
  -H "Authorization: YOUR_TOKEN" \
  -o message.eml
```
