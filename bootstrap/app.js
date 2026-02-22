import { Application, ConfigurationProvider, EnvironmentProvider, ErrorHandler } from '@ighx/hex';

import ApplicationProvider from '#providers/ApplicationProvider.js';
import MiddlewareProvider from '#providers/MiddlewareProvider.js';
import RouteProvider from '#providers/RouteProvider.js';

const app = new Application(import.meta.resolve('..'));

app.register(ApplicationProvider);
app.register(EnvironmentProvider);
app.register(ConfigurationProvider);
app.register(MiddlewareProvider);
app.register(RouteProvider);

app.singleton(ErrorHandler);

await app.boot();

export default app;
