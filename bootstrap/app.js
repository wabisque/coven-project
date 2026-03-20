import { Application, ErrorHandler } from '@ighx/hex';
import providers from '#bootstrap/providers.js';

const app = new Application(import.meta.resolve('..'));

app.register(...providers);

app.singleton(ErrorHandler, app => new ErrorHandler(app));

await app.boot();

export default app;
