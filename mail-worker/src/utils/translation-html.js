const SKIP_TAGS = new Set(['script', 'style', 'noscript', 'code', 'pre', 'textarea', 'title', 'head']);

export const TRANSLATE_MAX_TEXT_LENGTH = 20000;
export const TRANSLATE_BATCH_CHARS = 3000;
export const TRANSLATE_BATCH_NODES = 40;

export const TRANSLATE_LANGUAGES = {
	zh: 'Simplified Chinese',
	'zh-TW': 'Traditional Chinese',
	en: 'English',
	ja: 'Japanese',
	ko: 'Korean',
	fr: 'French',
	de: 'German',
	es: 'Spanish',
	ru: 'Russian',
	pt: 'Portuguese',
	it: 'Italian',
	ar: 'Arabic'
};

export function normalizeBaseUrl(value) {
	let url = String(value || '').trim();
	if (!url) return '';
	url = url.replace(/\/+$/, '');
	if (!/^https?:\/\//i.test(url)) {
		url = `https://${url}`;
	}
	try {
		new URL(url);
	} catch {
		return '';
	}
	return url;
}

export function parseModelList(data) {
	const list = Array.isArray(data) ? data : data?.data;
	if (!Array.isArray(list)) return [];
	const models = list
		.map(item => typeof item === 'string' ? item : item?.id)
		.filter(Boolean)
		.map(String);
	return [...new Set(models)].sort();
}

export function parseTranslationArray(content) {
	if (Array.isArray(content)) return content.map(String);
	let text = String(content || '').trim();
	if (!text) return [];
	text = text.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
	const start = text.indexOf('[');
	const end = text.lastIndexOf(']');
	if (start === -1 || end === -1 || end <= start) return [];
	try {
		const parsed = JSON.parse(text.slice(start, end + 1));
		if (Array.isArray(parsed)) return parsed.map(String);
		if (Array.isArray(parsed?.translations)) return parsed.translations.map(String);
		return [];
	} catch {
		return [];
	}
}

function isSkippableText(text) {
	if (!text) return true;
	if (!/\p{L}/u.test(text)) return true;
	if (/^(https?:\/\/|www\.)/i.test(text)) return true;
	if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text)) return true;
	return false;
}

export function collectTranslationSegments(document) {
	const segments = [];

	const walk = (node) => {
		if (!node) return;
		if (node.nodeType === 3) {
			const value = node.nodeValue || '';
			const text = value.trim();
			if (isSkippableText(text)) return;
			const index = value.indexOf(text);
			segments.push({
				node,
				text,
				leading: value.slice(0, index),
				trailing: value.slice(index + text.length)
			});
			return;
		}
		if (node.nodeType !== 1) return;
		const tag = String(node.tagName || '').toLowerCase();
		if (SKIP_TAGS.has(tag)) return;
		for (const child of Array.from(node.childNodes || [])) {
			walk(child);
		}
	};

	walk((document.body && document.body.childNodes?.length)
		? document.body
		: document.documentElement);
	return segments;
}

export function buildTranslationBatches(segments) {
	const batches = [];
	let current = [];
	let chars = 0;

	for (const segment of segments) {
		if (current.length && (current.length >= TRANSLATE_BATCH_NODES || chars + segment.text.length > TRANSLATE_BATCH_CHARS)) {
			batches.push(current);
			current = [];
			chars = 0;
		}
		current.push(segment);
		chars += segment.text.length;
	}

	if (current.length) {
		batches.push(current);
	}
	return batches;
}

export function applyTranslationBatch(batch, translations) {
	batch.forEach((segment, index) => {
		const value = typeof translations?.[index] === 'string' ? translations[index] : segment.text;
		segment.node.nodeValue = segment.leading + value + segment.trailing;
	});
}

export function textToHtml(text) {
	const value = String(text || '');
	if (!value) return '';
	const escaped = value
		.replace(/&/g, '&amp;')
		.replace(/</g, '&lt;')
		.replace(/>/g, '&gt;')
		.replace(/"/g, '&quot;');
	return `<div style="white-space: pre-wrap">${escaped}</div>`;
}

export function providerErrorMessage(text, status) {
	try {
		const data = JSON.parse(text);
		return data?.error?.message || data?.message || `HTTP ${status}`;
	} catch {
		return `HTTP ${status}`;
	}
}

export function targetLanguageName(code) {
	return TRANSLATE_LANGUAGES[code] || String(code || 'English');
}
