import { describe, it, expect, vi, beforeEach } from 'vitest';

const { ormMock } = vi.hoisted(() => ({ ormMock: vi.fn() }));

vi.mock('../src/entity/orm', () => ({ default: ormMock }));
vi.mock('../src/service/r2-service', () => ({ default: { getObj: vi.fn() } }));

import emailExportService from '../src/service/email-export-service.js';

const c = {
	req: { url: 'https://mail.example.com/api/email/export?emailId=42' },
	env: {},
};

const emailRow = {
	emailId: 42,
	userId: 7,
	sendEmail: 'alice@example.com',
	name: 'Alice',
	recipient: '[]',
	cc: '[]',
	bcc: '[]',
	subject: 'Hi',
	createTime: '2026-12-02 03:04:05',
	messageId: '<m@example.com>',
	content: '<p>hi</p>',
	text: 'hi',
	isDel: 0,
};

function mockDb({ row, attachments = [] } = {}) {
	const get = vi.fn().mockResolvedValue(row);
	const all = vi.fn().mockResolvedValue(attachments);
	const where = vi.fn(() => ({ get, all }));
	const from = vi.fn(() => ({ where }));
	ormMock.mockReturnValue({ select: vi.fn(() => ({ from })) });
}

describe('emailExportService', () => {
	beforeEach(() => {
		ormMock.mockReset();
	});

	it('rejects a non-owner', async () => {
		mockDb({ row: { ...emailRow, userId: 99 } });
		await expect(
			emailExportService.export(c, 42, { userId: 7, isAdmin: false })
		).rejects.toMatchObject({ code: 403 });
	});

	it('exports the owner mail as message/rfc822', async () => {
		mockDb({ row: emailRow });
		const res = await emailExportService.export(c, 42, { userId: 7, isAdmin: false });
		expect(res.headers.get('content-type')).toContain('message/rfc822');
		expect(res.headers.get('content-disposition')).toContain('attachment');
		const eml = await res.text();
		expect(eml).toContain('From: Alice <alice@example.com>');
		expect(eml).toContain('Subject: Hi');
		expect(eml).toContain('Message-ID: <m@example.com>');
	});

	it('lets an admin export another user mail', async () => {
		mockDb({ row: { ...emailRow, userId: 99 } });
		const res = await emailExportService.export(c, 42, { userId: 1, isAdmin: true });
		expect(res.status).toBe(200);
	});

	it('still produces a valid MIME entity without body or text', async () => {
		mockDb({ row: { ...emailRow, content: null, text: null } });
		const res = await emailExportService.export(c, 42, { userId: 7, isAdmin: false });
		const eml = await res.text();
		expect(eml).toContain('Content-Type: text/plain; charset=UTF-8');
	});

	it('rejects a missing mail', async () => {
		mockDb({ row: undefined });
		await expect(
			emailExportService.export(c, 42, { userId: 7, isAdmin: false })
		).rejects.toMatchObject({ code: 501 });
	});
});
