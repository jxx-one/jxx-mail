import orm from '../entity/orm';
import contact from '../entity/contact';
import { and, asc, eq, ne, sql } from 'drizzle-orm';
import BizError from '../error/biz-error';
import { t } from '../i18n/i18n';
import verifyUtils from '../utils/verify-utils';

const contactService = {

	list(c, userId) {
		return orm(c).select().from(contact)
			.where(eq(contact.userId, userId))
			.orderBy(asc(contact.name), asc(contact.email))
			.all();
	},

	async save(c, params, userId) {
		const name = String(params?.name ?? '').trim();
		const email = String(params?.email ?? '').trim();

		if (!email || !verifyUtils.isEmail(email)) {
			throw new BizError(t('notEmail'));
		}
		if (name.length > 100) {
			throw new BizError(t('contactNameTooLong'));
		}

		const contactId = Number(params?.contactId) || 0;
		if (contactId) {
			const existing = await this.selectOwned(c, contactId, userId);
			if (!existing) {
				throw new BizError(t('contactNotExist'));
			}
		}

		const duplicate = await orm(c).select().from(contact).where(
			and(
				eq(contact.userId, userId),
				sql`${contact.email} COLLATE NOCASE = ${email}`,
				contactId ? ne(contact.contactId, contactId) : undefined
			)
		).get();

		if (duplicate) {
			throw new BizError(t('contactExist'));
		}

		try {
			if (contactId) {
				await orm(c).update(contact).set({
					name,
					email,
					updateTime: sql`CURRENT_TIMESTAMP`
				}).where(and(
					eq(contact.contactId, contactId),
					eq(contact.userId, userId)
				)).run();
				return { contactId };
			}

			const row = await orm(c).insert(contact).values({ userId, name, email }).returning().get();
			return { contactId: row.contactId };
		} catch (e) {
			if (String(e?.message || '').toUpperCase().includes('UNIQUE')) {
				throw new BizError(t('contactExist'));
			}
			throw e;
		}
	},

	async remove(c, contactId, userId) {
		const id = Number(contactId);
		const existing = id ? await this.selectOwned(c, id, userId) : null;
		if (!existing) {
			throw new BizError(t('contactNotExist'));
		}

		await orm(c).delete(contact).where(
			and(eq(contact.contactId, id), eq(contact.userId, userId))
		).run();
	},

	selectOwned(c, contactId, userId) {
		return orm(c).select().from(contact).where(
			and(
				eq(contact.contactId, contactId),
				eq(contact.userId, userId)
			)
		).get();
	}
};

export default contactService;
