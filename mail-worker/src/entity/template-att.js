import { sqliteTable, text, integer } from 'drizzle-orm/sqlite-core';
import { sql } from 'drizzle-orm';

export const templateAtt = sqliteTable('template_att', {
	attId: integer('att_id').primaryKey({ autoIncrement: true }),
	templateId: integer('template_id').notNull(),
	userId: integer('user_id').notNull(),
	key: text('key').notNull(),
	filename: text('filename').notNull().default(''),
	mimeType: text('mime_type').notNull().default('application/octet-stream'),
	size: integer('size').notNull().default(0),
	createTime: text('create_time').default(sql`CURRENT_TIMESTAMP`).notNull()
});

export default templateAtt;
