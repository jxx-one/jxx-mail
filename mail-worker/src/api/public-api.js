import app from '../hono/hono';
import result from '../model/result';
import publicService from '../service/public-service';
import emailExportService from '../service/email-export-service';

app.post('/public/genToken', async (c) => {
	const data = await publicService.genToken(c, await c.req.json());
	return c.json(result.ok(data));
});

app.post('/public/emailList', async (c) => {
	const list = await publicService.emailList(c, await c.req.json());
	return c.json(result.ok(list));
});

app.post('/public/addUser', async (c) => {
	await publicService.addUser(c, await c.req.json());
	return c.json(result.ok());
});

app.post('/public/exportEmail', async (c) => {
	const { emailId } = await c.req.json();
	return emailExportService.export(c, emailId, { isAdmin: true });
});
