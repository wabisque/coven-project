import { RouteFacade as Route } from '@ighx/hex';

Route.get('/greetings/{name}', request => ({ message: `Hello ${request.params.get('name')}!` })).build();
