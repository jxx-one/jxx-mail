import orm from '../entity/orm';
import email from '../entity/email';
import { att } from '../entity/att';
import { and, eq } from 'drizzle-orm';
import { attConst, isDel } from '../const/entity-const';
import BizError from '../error/biz-error';
import { t } from '../i18n/i18n';
import r2Service from './r2-service';
import { rewriteInlineImages } from '../utils/eml-html';
import { buildEml, contentDisposition, emlFileName } from '../utils/eml-builder';

const emailExportService = {

	async export(c, emailId, { userId = 0, isAdmin = false } = {}) {
		const id = Number(emailId);
		if (!id) {
			throw new BizError(t('emailNotExist'));
		}

		const emailRow = await orm(c).select().from(email).where(
			and(
				eq(email.emailId, id),
				eq(email.isDel, isDel.NORMAL)
			)
		).get();

		if (!emailRow) {
			throw new BizError(t('emailNotExist'));
		}

		if (!isAdmin && emailRow.userId !== userId) {
			throw new BizError(t('noExportPerm'), 403);
		}

		const attachmentRows = await orm(c).select().from(att)
			.where(eq(att.emailId, id)).all();

		const origin = new URL(c.req.url).origin;
		const rewritten = rewriteInlineImages({
			html: emailRow.content || '',
			attachments: attachmentRows,
			origin
		});
		const loaded = await this.loadParts(c, attachmentRows, rewritten.usedKeys);

		const eml = buildEml({
			email: emailRow,
			html: rewritten.html,
			text: emailRow.text || '',
			inlineParts: [...loaded.inlineParts, ...rewritten.dataParts],
			attachments: loaded.attachments
		});

		return new Response(eml, {
			headers: {
				'Content-Type': 'message/rfc822; charset=utf-8',
				'Content-Disposition': contentDisposition(emlFileName(emailRow)),
				'Cache-Control': 'private, no-store'
			}
		});
	},

	async loadParts(c, attachmentRows, usedKeys) {
		const unique = new Map();

		for (const row of attachmentRows) {
			if (row?.key && !unique.has(row.key)) {
				unique.set(row.key, row);
			}
		}

		const inlineParts = [];
		const attachments = [];

		for (const row of unique.values()) {
			const content = await this.fetchBytes(c, row.key);
			if (!content) {
				continue;
			}

			const part = {
				contentId: row.contentId || '',
				mimeType: row.mimeType || 'application/octet-stream',
				filename: row.filename || 'attachment',
				content
			};

			if (usedKeys.has(row.key) || row.type === attConst.type.EMBED) {
				inlineParts.push(part);
			} else {
				attachments.push(part);
			}
		}

		return { inlineParts, attachments };
	},

	async fetchBytes(c, key) {
		const obj = await r2Service.getObj(c, key);
		if (!obj) {
			return null;
		}
		if (obj instanceof Uint8Array) {
			return obj;
		}
		if (obj instanceof ArrayBuffer) {
			return new Uint8Array(obj);
		}
		if (typeof obj.arrayBuffer === 'function') {
			return new Uint8Array(await obj.arrayBuffer());
		}
		return null;
	}
};

export default emailExportService;
