const CRLF = '\r\n';

function randomId() {
	if (globalThis.crypto?.randomUUID) {
		return crypto.randomUUID().replace(/-/g, '');
	}
	return Math.random().toString(16).slice(2) + Date.now().toString(16);
}

function sanitizeHeaderValue(value) {
	return String(value ?? '').replace(/[\r\n]+/g, ' ').trim();
}

function utf8Bytes(value) {
	return new TextEncoder().encode(String(value ?? ''));
}

function base64FromBytes(bytes) {
	let binary = '';
	const chunkSize = 0x8000;
	for (let i = 0; i < bytes.length; i += chunkSize) {
		binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
	}
	return btoa(binary);
}

function base64Lines(bytes) {
	const encoded = base64FromBytes(bytes);
	return encoded ? encoded.match(/.{1,76}/g).join(CRLF) : '';
}

function normalizeLines(value) {
	return String(value ?? '').replace(/\r\n|\r|\n/g, CRLF);
}

function encodeHeader(value) {
	const text = sanitizeHeaderValue(value);
	if (!text) {
		return '';
	}

	if (/^[\x20-\x7E]*$/.test(text)) {
		return text;
	}

	const bytes = utf8Bytes(text);
	const words = [];
	let start = 0;

	while (start < bytes.length) {
		let end = Math.min(start + 45, bytes.length);
		while (end < bytes.length && (bytes[end] & 0xC0) === 0x80) {
			end--;
		}
		words.push('=?UTF-8?B?' + base64FromBytes(bytes.subarray(start, end)) + '?=');
		start = end;
	}

	return words.join(CRLF + ' ');
}

function cleanAddress(address) {
	return String(address ?? '').replace(/[\r\n<>]/g, '').trim();
}

function formatMailbox(item) {
	const address = cleanAddress(item?.address);
	if (!address) {
		return '';
	}

	const name = sanitizeHeaderValue(item?.name);
	if (!name) {
		return `<${address}>`;
	}

	if (/^[\x20-\x7E]*$/.test(name)) {
		const value = /[",;:<>@\\]/.test(name)
			? `"${name.replace(/["\\]/g, '\\$&')}"`
			: name;
		return `${value} <${address}>`;
	}

	return `${encodeHeader(name)} <${address}>`;
}

function parseAddressList(value) {
	if (!value) {
		return [];
	}

	let list = value;
	if (typeof value === 'string') {
		try {
			list = JSON.parse(value);
		} catch {
			return [];
		}
	}

	if (!Array.isArray(list)) {
		return [];
	}

	return list
		.map(item => typeof item === 'string'
			? { address: item, name: '' }
			: { address: item?.address, name: item?.name || '' })
		.filter(item => item.address);
}

function normalizeMessageId(value) {
	const text = sanitizeHeaderValue(value);
	if (!text) {
		return '';
	}

	const inner = text.replace(/[<>]/g, '').trim();
	return inner ? `<${inner}>` : '';
}

function normalizeReferences(value) {
	if (Array.isArray(value)) {
		return value.map(item => normalizeMessageId(item)).filter(Boolean).join(' ');
	}

	const text = sanitizeHeaderValue(value);
	if (!text) {
		return '';
	}

	return text.split(/\s+/).map(item => normalizeMessageId(item)).filter(Boolean).join(' ');
}

function formatDate(value) {
	let text = String(value ?? '').trim();
	if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(text)) {
		text = text.replace(' ', 'T') + 'Z';
	}

	const date = new Date(text);
	const finalDate = Number.isNaN(date.getTime()) ? new Date() : date;
	return finalDate.toUTCString().replace('GMT', '+0000');
}

function normalizeContentId(value) {
	return sanitizeHeaderValue(value).replace(/^<|>$/g, '').trim();
}

function toAsciiFilename(name) {
	const cleaned = sanitizeHeaderValue(name)
		.replace(/[^\x20-\x7E]/g, '_')
		.replace(/["\\]/g, '_')
		.trim();
	return cleaned || 'attachment';
}

function encodeRfc2231(value) {
	return encodeURIComponent(String(value ?? ''))
		.replace(/[!'()*]/g, char => '%' + char.charCodeAt(0).toString(16).toUpperCase());
}

function textPart(text) {
	return {
		headers: [
			'Content-Type: text/plain; charset=UTF-8',
			'Content-Transfer-Encoding: base64'
		],
		body: base64Lines(utf8Bytes(normalizeLines(text)))
	};
}

function htmlPart(html) {
	return {
		headers: [
			'Content-Type: text/html; charset=UTF-8',
			'Content-Transfer-Encoding: base64'
		],
		body: base64Lines(utf8Bytes(normalizeLines(html)))
	};
}

function attachmentPart(part, disposition) {
	const mimeType = sanitizeHeaderValue(part?.mimeType) || 'application/octet-stream';
	const filename = sanitizeHeaderValue(part?.filename) || 'attachment';
	const ascii = toAsciiFilename(filename);
	const encoded = encodeRfc2231(filename);
	const headers = [
		`Content-Type: ${mimeType}; name="${ascii}"; name*=UTF-8''${encoded}`,
		'Content-Transfer-Encoding: base64',
		`Content-Disposition: ${disposition}; filename="${ascii}"; filename*=UTF-8''${encoded}`
	];

	if (disposition === 'inline') {
		headers.push(`Content-ID: <${normalizeContentId(part?.contentId) || randomId()}>`);
	}

	return {
		headers,
		body: base64Lines(part?.content || new Uint8Array())
	};
}

function renderPart(part) {
	return part.headers.join(CRLF) + CRLF + CRLF + part.body;
}

function multipartEntity(subtype, parts, boundary = randomId()) {
	const body = parts
		.map(part => `--${boundary}${CRLF}${renderPart(part)}${CRLF}`)
		.join('') + `--${boundary}--`;
	return {
		headers: [`Content-Type: multipart/${subtype}; boundary="${boundary}"`],
		body
	};
}

function renderEntity(entity) {
	return entity.headers.join(CRLF) + CRLF + CRLF + entity.body;
}

function generatedMessageId(email) {
	const domain = String(email?.sendEmail || '').split('@')[1]
		?.replace(/[^A-Za-z0-9.-]/g, '') || 'jxx-mail.local';
	return `<email-${email?.emailId || 'unknown'}@${domain}>`;
}

export function emlFileName(email) {
	const subject = sanitizeHeaderValue(email?.subject).replace(/\.eml$/i, '');
	const base = subject.replace(/[\\/:*?"<>|]/g, '_').slice(0, 80) || `email-${email?.emailId || ''}`;
	return `${base}.eml`;
}

export function contentDisposition(filename) {
	const safeFilename = sanitizeHeaderValue(filename) || 'email.eml';
	return `attachment; filename="${toAsciiFilename(safeFilename)}"; filename*=UTF-8''${encodeRfc2231(safeFilename)}`;
}

export function buildEml({ email, html = '', text = '', inlineParts = [], attachments = [] }) {
	const headers = [];

	const from = formatMailbox({ name: email?.name, address: email?.sendEmail });
	if (from) {
		headers.push(`From: ${from}`);
	}

	const to = parseAddressList(email?.recipient);
	if (!to.length && email?.toEmail) {
		to.push({ address: email.toEmail, name: email.toName || '' });
	}
	const toLine = to.map(formatMailbox).filter(Boolean).join(', ');
	if (toLine) {
		headers.push(`To: ${toLine}`);
	}

	const ccLine = parseAddressList(email?.cc).map(formatMailbox).filter(Boolean).join(', ');
	if (ccLine) {
		headers.push(`Cc: ${ccLine}`);
	}

	const bccLine = parseAddressList(email?.bcc).map(formatMailbox).filter(Boolean).join(', ');
	if (bccLine) {
		headers.push(`Bcc: ${bccLine}`);
	}

	headers.push(`Subject: ${encodeHeader(email?.subject || '')}`);
	headers.push(`Date: ${formatDate(email?.createTime)}`);
	headers.push(`Message-ID: ${normalizeMessageId(email?.messageId) || generatedMessageId(email)}`);

	const inReplyTo = normalizeMessageId(email?.inReplyTo);
	if (inReplyTo) {
		headers.push(`In-Reply-To: ${inReplyTo}`);
	}

	const references = normalizeReferences(email?.relation);
	if (references) {
		headers.push(`References: ${references}`);
	}

	headers.push('MIME-Version: 1.0');

	const alternatives = [];
	if (text) {
		alternatives.push(textPart(text));
	}
	if (html) {
		alternatives.push(htmlPart(html));
	}
	if (!alternatives.length) {
		alternatives.push(textPart(''));
	}

	let entity = alternatives.length === 1
		? alternatives[0]
		: multipartEntity('alternative', alternatives);

	if (inlineParts.length) {
		entity = multipartEntity('related', [
			entity,
			...inlineParts.map(part => attachmentPart(part, 'inline'))
		]);
	}

	if (attachments.length) {
		entity = multipartEntity('mixed', [
			entity,
			...attachments.map(part => attachmentPart(part, 'attachment'))
		]);
	}

	return headers.join(CRLF) + CRLF + renderEntity(entity) + CRLF;
}
