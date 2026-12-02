import orm from '../entity/orm';
import template from '../entity/template';
import templateAtt from '../entity/template-att';
import { and, desc, eq, sql } from 'drizzle-orm';
import BizError from '../error/biz-error';
import { t } from '../i18n/i18n';
import fileUtils from '../utils/file-utils';
import r2Service from './r2-service';
import constant from '../const/constant';
import { isDangerousAttType } from '../utils/att-headers';

const templateService = {

	async list(c, userId) {
		return orm(c).select({
			templateId: template.templateId,
			name: template.name,
			subject: template.subject,
			createTime: template.createTime,
			updateTime: template.updateTime,
			attCount: sql`(SELECT COUNT(*) FROM template_att WHERE template_att.template_id = ${template.templateId})`.as('attCount')
		}).from(template)
			.where(eq(template.userId, userId))
			.orderBy(desc(template.updateTime), desc(template.templateId))
			.all();
	},

	async detail(c, templateId, userId) {
		const id = Number(templateId);
		const row = id ? await this.selectOwned(c, id, userId) : null;
		if (!row) {
			throw new BizError(t('templateNotExist'));
		}

		const attRows = await orm(c).select().from(templateAtt)
			.where(eq(templateAtt.templateId, id))
			.orderBy(templateAtt.attId)
			.all();

		const attachments = [];
		for (const attRow of attRows) {
			const bytes = await this.fetchBytes(c, attRow.key);
			if (!bytes) {
				continue;
			}
			attachments.push({
				attId: attRow.attId,
				filename: attRow.filename,
				size: attRow.size,
				contentType: attRow.mimeType,
				content: this.toBase64(bytes)
			});
		}

		return { ...row, attachments };
	},

	async save(c, params, userId) {
		const name = String(params?.name ?? '').trim();
		if (!name) {
			throw new BizError(t('templateNameRequired'));
		}
		if (name.length > 50) {
			throw new BizError(t('templateNameTooLong'));
		}

		const content = String(params?.content ?? '');
		const text = String(params?.text ?? '');
		const contentBytes = new TextEncoder().encode(content).length
			+ new TextEncoder().encode(text).length;
		if (contentBytes > 1_900_000) {
			throw new BizError(t('templateContentTooLarge'));
		}

		const attachments = Array.isArray(params?.attachments) ? params.attachments : [];
		if (attachments.length > constant.TEMPLATE_ATTACHMENT_MAX_COUNT) {
			throw new BizError(t('attLimit'));
		}

		let totalSize = 0;
		for (const item of attachments) {
			totalSize += Math.max(0, Number(item?.size) || this.base64Size(item?.content));
		}
		if (totalSize > constant.TEMPLATE_ATTACHMENT_TOTAL_LIMIT) {
			throw new BizError(t('templateAttTooLarge'));
		}

		const values = {
			name,
			subject: String(params?.subject ?? ''),
			content,
			text
		};

		const templateId = Number(params?.templateId) || 0;
		let id = templateId;
		let oldAttRows = [];

		if (id) {
			const existing = await this.selectOwned(c, id, userId);
			if (!existing) {
				throw new BizError(t('templateNotExist'));
			}
			oldAttRows = await orm(c).select().from(templateAtt)
				.where(eq(templateAtt.templateId, id))
				.all();

			await orm(c).update(template).set({
				...values,
				updateTime: sql`CURRENT_TIMESTAMP`
			}).where(and(eq(template.templateId, id), eq(template.userId, userId))).run();
		} else {
			const row = await orm(c).insert(template).values({ ...values, userId })
				.returning().get();
			id = row.templateId;
		}

		let newAttRows = [];
		try {
			newAttRows = await this.uploadAttachments(c, id, userId, attachments);

			const statements = [];
			if (oldAttRows.length) {
				statements.push(c.env.db.prepare(`DELETE FROM template_att WHERE template_id = ?`).bind(id));
			}
			for (const row of newAttRows) {
				statements.push(c.env.db.prepare(
					`INSERT INTO template_att (template_id, user_id, key, filename, mime_type, size) VALUES (?, ?, ?, ?, ?, ?)`
				).bind(row.templateId, row.userId, row.key, row.filename, row.mimeType, row.size));
			}
			if (statements.length) {
				await c.env.db.batch(statements);
			}
		} catch (e) {
			await this.deleteObjects(c, newAttRows.map(row => row.key));
			if (!templateId) {
				await orm(c).delete(template).where(eq(template.templateId, id)).run();
			}
			throw e;
		}

		if (oldAttRows.length) {
			await this.deleteObjects(c, oldAttRows.map(row => row.key));
		}

		return { templateId: id };
	},

	async rename(c, params, userId) {
		const id = Number(params?.templateId);
		const name = String(params?.name ?? '').trim();
		if (!id) {
			throw new BizError(t('templateNotExist'));
		}
		if (!name) {
			throw new BizError(t('templateNameRequired'));
		}
		if (name.length > 50) {
			throw new BizError(t('templateNameTooLong'));
		}

		const existing = await this.selectOwned(c, id, userId);
		if (!existing) {
			throw new BizError(t('templateNotExist'));
		}

		await orm(c).update(template).set({
			name,
			updateTime: sql`CURRENT_TIMESTAMP`
		}).where(and(eq(template.templateId, id), eq(template.userId, userId))).run();

		return { templateId: id };
	},

	async remove(c, templateId, userId) {
		const id = Number(templateId);
		const existing = id ? await this.selectOwned(c, id, userId) : null;
		if (!existing) {
			throw new BizError(t('templateNotExist'));
		}

		const attRows = await orm(c).select().from(templateAtt)
			.where(eq(templateAtt.templateId, id))
			.all();

		await orm(c).delete(templateAtt).where(eq(templateAtt.templateId, id)).run();
		await orm(c).delete(template).where(
			and(eq(template.templateId, id), eq(template.userId, userId))
		).run();
		await this.deleteObjects(c, attRows.map(row => row.key));
	},

	selectOwned(c, templateId, userId) {
		return orm(c).select().from(template).where(
			and(
				eq(template.templateId, templateId),
				eq(template.userId, userId)
			)
		).get();
	},

	async uploadAttachments(c, templateId, userId, attachments) {
		const rows = [];
		try {
			for (const item of attachments) {
				const raw = String(item?.content || '');
				const base64 = raw.startsWith('data:') ? raw.split(',')[1] || '' : raw;
				if (!base64) {
					continue;
				}

				const bytes = fileUtils.base64ToUint8Array(base64);
				if (!bytes.length) {
					continue;
				}

				const filename = String(item?.filename || 'attachment');
				const mimeType = String(item?.contentType || item?.mimeType || item?.type || 'application/octet-stream');
				const key = `${constant.TEMPLATE_ATTACHMENT_PREFIX}${userId}/${crypto.randomUUID()}${fileUtils.getExtFileName(filename).slice(0, 10)}`;

				await r2Service.putObj(c, key, bytes, {
					contentType: isDangerousAttType(mimeType) ? 'application/octet-stream' : mimeType,
					contentDisposition: `attachment;filename=${filename.replace(/["\r\n]/g, '')}`
				});

				rows.push({
					templateId,
					userId,
					key,
					filename,
					mimeType,
					size: bytes.length
				});
			}
			return rows;
		} catch (e) {
			await this.deleteObjects(c, rows.map(row => row.key));
			throw e;
		}
	},

	async deleteObjects(c, keys) {
		const unique = [...new Set(keys.filter(Boolean))];
		if (!unique.length) {
			return;
		}
		try {
			await r2Service.delete(c, unique);
		} catch (e) {
			console.error('删除模板附件失败：', e);
		}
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
	},

	toBase64(bytes) {
		let binary = '';
		const chunkSize = 0x8000;
		for (let i = 0; i < bytes.length; i += chunkSize) {
			binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
		}
		return btoa(binary);
	},

	base64Size(value) {
		const raw = String(value || '');
		const base64 = raw.startsWith('data:') ? raw.split(',')[1] || '' : raw;
		if (!base64) {
			return 0;
		}
		const padding = (base64.match(/=*$/) || [''])[0].length;
		return Math.floor((base64.length * 3) / 4) - padding;
	}
};

export default templateService;
