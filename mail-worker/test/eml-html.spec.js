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
