const constant = {
	TOKEN_HEADER: 'Authorization',
	JWT_UID: 'user_id:',
	JWT_TOKEN: 'token:',
	TOKEN_EXPIRE: 60 * 60 * 24 * 30,
	// Bump this number to invalidate every existing login token.
	AUTH_GEN: 1,
	ATTACHMENT_PREFIX: 'attachments/',
	TEMPLATE_ATTACHMENT_PREFIX: 'template-attachments/',
	// Workers request body limit: Free/Pro 100MB, Business 200MB, Enterprise up to 5GB.
	// Attachments are sent as base64 JSON, which expands by roughly 1/3.
	TEMPLATE_ATTACHMENT_MAX_COUNT: 10,
	TEMPLATE_ATTACHMENT_TOTAL_LIMIT: 100 * 1024 * 1024,
	BACKGROUND_PREFIX: 'static/background/',
	ADMIN_ROLE: {
		name: 'admin',
		sendCount: 0,
		sendType: 'count',
		accountCount: 0
	}
}

export default constant
