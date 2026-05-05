import { RouteFacade } from '@ighx/hex';
import TestController from '#app/controllers/TestController.js';

export default function routes(): void {
  RouteFacade.get('/greetings/{name}', [TestController, 'greet']);
  RouteFacade.get('/view', [TestController, 'view']);
}
