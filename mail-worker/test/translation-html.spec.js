import { describe, it, expect } from 'vitest';
import { parseHTML } from 'linkedom';
import {
	applyTranslationBatch,
	collectTranslationSegments,
	normalizeBaseUrl,
	parseModelList,
	parseTranslationArray,
	textToHtml
} from '../src/utils/translation-html.js';

describe('translation-html', () => {
	it('collects visible text and skips style/script/code', () => {
		const { document } = parseHTML('<div><style>.a{}</style><p>Hello <strong>world</strong></p><script>x()</script><code>const a = 1</code></div>');
		const segments = collectTranslationSegments(document);
		expect(segments.map(segment => segment.text)).toEqual(['Hello', 'world']);
	});

	it('applies translations while preserving tags and whitespace', () => {
		const { document } = parseHTML('<p>Hello <strong> world </strong></p>');
		const segments = collectTranslationSegments(document);
		applyTranslationBatch(segments, ['你好', '世界']);
		const html = document.toString();
		expect(html).toContain('你好');
		expect(html).toContain('<strong> 世界 </strong>');
	});

	it('parses fenced JSON arrays', () => {
		expect(parseTranslationArray('```json\n["你好","世界"]\n```')).toEqual(['你好', '世界']);
		expect(parseTranslationArray('{"translations":["a","b"]}')).toEqual(['a', 'b']);
		expect(parseTranslationArray('not json')).toEqual([]);
	});

	it('parses OpenAI model lists', () => {
		expect(parseModelList({ data: [{ id: 'gpt-4o' }, { id: 'gpt-4o-mini' }, { id: 'gpt-4o' }] }))
			.toEqual(['gpt-4o', 'gpt-4o-mini']);
		expect(parseModelList({ data: 'bad' })).toEqual([]);
	});

	it('normalizes base URLs', () => {
		expect(normalizeBaseUrl('https://api.openai.com/v1/')).toBe('https://api.openai.com/v1');
		expect(normalizeBaseUrl('api.example.com/v1')).toBe('https://api.example.com/v1');
		expect(normalizeBaseUrl('')).toBe('');
	});

	it('escapes text-only mail into HTML', () => {
		expect(textToHtml('a < b & c')).toContain('a &lt; b &amp; c');
	});
});
