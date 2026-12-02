import app from '../hono/hono';
import result from '../model/result';
import userContext from '../security/user-context';
import templateService from '../service/template-service';

app.get('/template/list', async (c) => {
	const data = await templateService.list(c, userContext.getUserId(c));
	return c.json(result.ok(data));
});

app.get('/template/detail', async (c) => {
	const data = await templateService.detail(c, c.req.query('templateId'), userContext.getUserId(c));
	return c.json(result.ok(data));
});

app.post('/template/save', async (c) => {
	const data = await templateService.save(c, await c.req.json(), userContext.getUserId(c));
	return c.json(result.ok(data));
});

app.post('/template/rename', async (c) => {
	const data = await templateService.rename(c, await c.req.json(), userContext.getUserId(c));
	return c.json(result.ok(data));
});

app.delete('/template/delete', async (c) => {
	await templateService.remove(c, c.req.query('templateId'), userContext.getUserId(c));
	return c.json(result.ok());
});
