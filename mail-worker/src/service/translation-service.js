import orm from '../entity/orm';
import email from '../entity/email';
import { and, eq } from 'drizzle-orm';
import { isDel } from '../const/entity-const';
import BizError from '../error/biz-error';
import { t } from '../i18n/i18n';
import settingService from './setting-service';
import KvConst from '../const/kv-const';
import { parseHTML } from 'linkedom';
import {
	applyTranslationBatch,
	buildTranslationBatches,
	collectTranslationSegments,
	normalizeBaseUrl,
	parseModelList,
	parseTranslationArray,
	providerErrorMessage,
	targetLanguageName,
	textToHtml,
	TRANSLATE_MAX_TEXT_LENGTH
} from '../utils/translation-html';

const CACHE_TTL = 60 * 60 * 24 * 3;

function timeoutSignal(ms) {
	if (typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function') {
		return AbortSignal.timeout(ms);
	}
	return undefined;
}

async function providerFetch(url, options) {
	try {
		return await fetch(url, options);
	} catch (e) {
		throw new BizError(t('translateProviderError', { msg: e.message }));
	}
}

const translationService = {

	async listModels(c, params = {}) {
		const setting = await settingService.query(c);
		const baseUrl = normalizeBaseUrl(params?.baseUrl || setting.translateBaseUrl);
		let apiKey = String(params?.apiKey || '').trim();
		if (!apiKey || apiKey.includes('******')) {
			apiKey = setting.translateApiKey;
		}
		if (!baseUrl || !apiKey) {
			throw new BizError(t('translateNotConfigured'));
		}

		const res = await providerFetch(`${baseUrl}/models`, {
			headers: { Authorization: `Bearer ${apiKey}` },
			signal: timeoutSignal(15000)
		});
		const text = await res.text();
		if (!res.ok) {
			throw new BizError(t('translateProviderError', { msg: providerErrorMessage(text, res.status) }));
		}

		let data;
		try {
			data = JSON.parse(text);
		} catch {
			throw new BizError(t('translateProviderError', { msg: 'invalid JSON response' }));
		}
		return { models: parseModelList(data) };
	},

	async getUserConfig(c) {
		const setting = await settingService.query(c);
		let models = Array.isArray(setting.translateModels) ? [...setting.translateModels] : [];
		if (setting.translateModel && !models.includes(setting.translateModel)) {
			models = [setting.translateModel, ...models];
		}
		const enabled = setting.translateEnabled === 0
			&& !!setting.translateBaseUrl
			&& !!setting.translateApiKey
			&& models.length > 0;
		return {
			enabled,
			models,
			defaultModel: setting.translateModel || models[0] || '',
			target: setting.translateTarget || ''
		};
	},

	async translate(c, params, user) {
		const emailId = Number(params?.emailId);
		if (!emailId) {
			throw new BizError(t('emailNotExist'));
		}

		const emailRow = await orm(c).select().from(email).where(
			and(eq(email.emailId, emailId), eq(email.isDel, isDel.NORMAL))
		).get();
		if (!emailRow) {
			throw new BizError(t('emailNotExist'));
		}

		const isAdmin = !!user?.email && user.email === c.env.admin;
		if (!isAdmin && emailRow.userId !== user?.userId) {
			throw new BizError(t('noExportPerm'), 403);
		}

		const setting = await settingService.query(c);
		if (setting.translateEnabled !== 0) {
			throw new BizError(t('translateDisabled'));
		}

		const baseUrl = normalizeBaseUrl(setting.translateBaseUrl);
		const apiKey = setting.translateApiKey;
		const models = Array.isArray(setting.translateModels) && setting.translateModels.length
			? setting.translateModels
			: (setting.translateModel ? [setting.translateModel] : []);
		if (!baseUrl || !apiKey || !models.length) {
			throw new BizError(t('translateNotConfigured'));
		}

		const model = String(params?.model || setting.translateModel || models[0]).trim();
		if (!model) {
			throw new BizError(t('translateModelRequired'));
		}
		const allowedModels = new Set([...models, setting.translateModel].filter(Boolean));
		if (!allowedModels.has(model)) {
			throw new BizError(t('translateModelInvalid'));
		}

		const targetLang = String(params?.targetLang || setting.translateTarget || 'zh').trim();
		const cacheKey = `${KvConst.TRANSLATE_CACHE}${emailId}:${targetLang}:${model}`;
		const cached = await c.env.kv.get(cacheKey);
		if (cached) {
			return { html: cached, model, targetLang, cached: true };
		}

		const html = emailRow.content || textToHtml(emailRow.text);
		if (!html) {
			throw new BizError(t('translateEmpty'));
		}

		const translatedHtml = await this.translateHtml({
			html,
			targetLang,
			model,
			baseUrl,
			apiKey
		});

		await c.env.kv.put(cacheKey, translatedHtml, { expirationTtl: CACHE_TTL });
		return { html: translatedHtml, model, targetLang, cached: false };
	},

	async translateHtml({ html, targetLang, model, baseUrl, apiKey }) {
		const source = String(html || '');
		const wrapped = source.includes('<body')
			? source
			: `<!DOCTYPE html><html><body>${source}</body></html>`;
		const { document } = parseHTML(wrapped);
		const segments = collectTranslationSegments(document);
		const totalChars = segments.reduce((sum, segment) => sum + segment.text.length, 0);
		if (totalChars > TRANSLATE_MAX_TEXT_LENGTH) {
			throw new BizError(t('translateTooLong', { max: TRANSLATE_MAX_TEXT_LENGTH }));
		}
		if (!segments.length) {
			return document.toString();
		}

		const languageName = targetLanguageName(targetLang);
		for (const batch of buildTranslationBatches(segments)) {
			const texts = batch.map(segment => segment.text);
			const translations = await this.callProvider({
				baseUrl,
				apiKey,
				model,
				languageName,
				texts
			});
			if (!Array.isArray(translations) || translations.length !== texts.length) {
				throw new BizError(t('translateProviderError', { msg: 'translation count mismatch' }));
			}
			applyTranslationBatch(batch, translations);
		}

		return document.toString();
	},

	async callProvider({ baseUrl, apiKey, model, languageName, texts }) {
		const res = await providerFetch(`${baseUrl}/chat/completions`, {
			method: 'POST',
			headers: {
				Authorization: `Bearer ${apiKey}`,
				'Content-Type': 'application/json'
			},
			body: JSON.stringify({
				model,
				temperature: 0,
				messages: [
					{
						role: 'system',
						content: `You are a professional translator. Translate every string in the user's JSON array into ${languageName}. Preserve names, numbers, URLs, email addresses, and placeholders such as {{domain}} exactly. Return only a JSON array of translated strings in the same order and with the same length. Do not use markdown or add explanations.`
					},
					{
						role: 'user',
						content: JSON.stringify(texts)
					}
				]
			}),
			signal: timeoutSignal(60000)
		});

		const text = await res.text();
		if (!res.ok) {
			throw new BizError(t('translateProviderError', { msg: providerErrorMessage(text, res.status) }));
		}

		let data;
		try {
			data = JSON.parse(text);
		} catch {
			throw new BizError(t('translateProviderError', { msg: 'invalid JSON response' }));
		}

		const content = data?.choices?.[0]?.message?.content ?? data?.choices?.[0]?.text ?? '';
		const translations = parseTranslationArray(content);
		if (!translations.length) {
			throw new BizError(t('translateProviderError', { msg: 'empty translation result' }));
		}
		return translations;
	}
};

export default translationService;
