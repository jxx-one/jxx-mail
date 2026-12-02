import { defineConfig } from 'vitest/config';

export default defineConfig({
	test: {
		environment: 'node',
		include: [
			'test/eml-builder.spec.js',
			'test/eml-html.spec.js',
			'test/email-export-service.spec.js',
			'test/translation-html.spec.js',
		],
	},
});
