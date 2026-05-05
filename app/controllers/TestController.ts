import { request, type Request, view } from '@ighx/hex';
import Controller from '#controllers/Controller.js';

export default class TestController extends Controller {
  greet() {
    return {
      message: `Hello ${request().get('name')}!`,
      path: request().path,
      search: request().search,
      query: request().query.all,
      input: request().input.all,
    };
  }

  view(request: Request) {
    return view('test', {
      data: {
        title: 'My Test View',
        message: 'This is a test!',
        ...request.all,
      },
    });
  }
}
