import app from '../hono/hono';
import result from '../model/result';
import userContext from '../security/user-context';
import contactService from '../service/contact-service';

app.get('/contact/list', async (c) => {
	const data = await contactService.list(c, userContext.getUserId(c));
	return c.json(result.ok(data));
});

app.post('/contact/save', async (c) => {
	const data = await contactService.save(c, await c.req.json(), userContext.getUserId(c));
	return c.json(result.ok(data));
});

app.delete('/contact/delete', async (c) => {
	await contactService.remove(c, c.req.query('contactId'), userContext.getUserId(c));
	return c.json(result.ok());
});
