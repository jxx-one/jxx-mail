import { parseHTML } from 'linkedom';

const DOMAIN_TOKEN = '{{domain}}';

function randomId() {
	if (globalThis.crypto?.randomUUID) {
		return crypto.randomUUID().replace(/-/g, '');
	}
	return Math.random().toString(16).slice(2) + Date.now().toString(16);
}

function normalizeContentId(value) {
	return String(value ?? '').replace(/^<|>$/g, '').trim();
}

function base64ToBytes(value) {
	const binary = atob(String(value ?? '').replace(/\s+/g, ''));
	const bytes = new Uint8Array(binary.length);
	for (let i = 0; i < binary.length; i++) {
		bytes[i] = binary.charCodeAt(i);
	}
	return bytes;
}

function decodeDataUri(src) {
	const match = /^data:([^;,]*)(;base64)?,(.*)$/s.exec(src);
	if (!match) {
		return null;
	}

	const mimeType = match[1] || 'application/octet-stream';
	const payload = match[3] || '';
	const content = match[2]
		? base64ToBytes(payload)
		: new TextEncoder().encode(decodeURIComponent(payload));

	return { mimeType, content };
}

function extFromMime(mimeType) {
	const map = {
		'image/png': 'png',
		'image/jpeg': 'jpg',
		'image/gif': 'gif',
		'image/webp': 'webp',
		'image/svg+xml': 'svg',
	};
	return map[mimeType] || 'bin';
}

export function rewriteInlineImages({
	html,
	attachments = [],
	origin = '',
	createId = randomId,
}) {
	const source = String(html ?? '');
	if (!source) {
		return { html: '', usedKeys: new Set(), dataParts: [] };
	}

	const { document } = parseHTML(source);
	const byKey = new Map();
	const byContentId = new Map();

	for (const item of attachments) {
		if (!item?.key) {
			continue;
		}
		if (!byKey.has(item.key)) {
			byKey.set(item.key, item);
		}
		const contentId = normalizeContentId(item.contentId);
		if (contentId && !byContentId.has(contentId)) {
			byContentId.set(contentId, item);
		}
	}

	const usedKeys = new Set();
	const dataParts = [];

	for (const img of Array.from(document.querySelectorAll('img'))) {
		const src = img.getAttribute('src');
		if (!src) {
			continue;
		}

		if (src.startsWith(DOMAIN_TOKEN)) {
			const key = src.slice(DOMAIN_TOKEN.length).replace(/^\/+/, '');
			const item = byKey.get(key);
			if (item) {
				const contentId = normalizeContentId(item.contentId) || createId();
				item.contentId = contentId;
				usedKeys.add(item.key);
				img.setAttribute('src', `cid:${contentId}`);
			} else {
				img.setAttribute('src', `${origin}/oss/${key}`);
			}
			continue;
		}

		if (src.startsWith('cid:')) {
			const contentId = normalizeContentId(src.slice(4));
			const item = byContentId.get(contentId);
			if (item) {
				usedKeys.add(item.key);
				img.setAttribute('src', `cid:${contentId}`);
			}
			continue;
		}

		if (src.startsWith('data:')) {
			const data = decodeDataUri(src);
			if (data) {
				const contentId = createId();
				dataParts.push({
					contentId,
					mimeType: data.mimeType,
					filename: `inline-${contentId}.${extFromMime(data.mimeType)}`,
					content: data.content,
				});
				img.setAttribute('src', `cid:${contentId}`);
			}
		}
	}

	const output = document.toString().replace(
		/\{\{domain\}\}([^"'\s)]*)/g,
		(_, key) => `${origin}/oss/${key.replace(/^\/+/, '')}`
	);

	return { html: output, usedKeys, dataParts };
}
