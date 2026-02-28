import { RouteFacade as Route } from '@ighx/hex';

import TestController from '#app/controllers/TestController.js';

Route.get('/greetings/{name}', [TestController, 'test']).build();
