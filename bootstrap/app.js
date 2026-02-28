import { Application, ErrorHandler } from '@ighx/hex';

import providers from './providers.js';

const app = new Application(import.meta.resolve('..'));

app.register(...providers);

app.singleton(ErrorHandler);

await app.boot();

export default app;
