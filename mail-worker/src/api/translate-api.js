import app from '../hono/hono';
import result from '../model/result';
import userContext from '../security/user-context';
import translationService from '../service/translation-service';

app.get('/email/translate/config', async (c) => {
	const data = await translationService.getUserConfig(c);
	return c.json(result.ok(data));
});

app.post('/email/translate', async (c) => {
	const data = await translationService.translate(c, await c.req.json(), userContext.getUser(c));
	return c.json(result.ok(data));
});
