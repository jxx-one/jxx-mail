import { describe, it, expect } from 'vitest';
import { buildEml, emlFileName } from '../src/utils/eml-builder.js';

const email = {
	emailId: 42,
	sendEmail: 'alice@example.com',
	name: 'Alice',
	recipient: JSON.stringify([{ address: 'bob@example.com', name: 'Bob' }]),
	cc: '[]',
	bcc: '[]',
	subject: 'Hello 世界',
	createTime: '2026-12-02 03:04:05',
	messageId: '<abc@example.com>',
	inReplyTo: '',
	relation: '',
	toEmail: 'bob@example.com',
	toName: 'Bob',
};

describe('buildEml', () => {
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
			email,
			html: '<p>hi</p>',
			text: 'hi',
			inlineParts: [{
				contentId: '<img1@example.com>',
				mimeType: 'image/png',
				filename: 'a.png',
				content: new Uint8Array([1, 2, 3]),
			}],
			attachments: [{
				mimeType: 'application/pdf',
				filename: '报告.pdf',
				content: new Uint8Array([4, 5, 6]),
			}],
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
		const eml = buildEml({
			email: { ...email, subject: 'a\r\nBcc: evil@example.com' },
			html: 'x',
		});
		expect(eml).not.toMatch(/(?<!\r)\n/);
		expect(eml.split('\r\n').some(line => line === 'Bcc: evil@example.com')).toBe(false);
	});

	it('sanitizes the download filename', () => {
		expect(emlFileName({ ...email, subject: 'a/b:c*?' })).toBe('a_b_c__.eml');
		expect(emlFileName({ ...email, subject: '   ' })).toBe('email-42.eml');
		expect(emlFileName({ ...email, subject: 'report.eml' })).toBe('report.eml');
	});
});
