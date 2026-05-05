import { Application } from '@ighx/hex';
import providers from '#bootstrap/providers.js';

const app = new Application(import.meta.resolve('..'));

app.register(...providers);

await app.boot();

export default app;
