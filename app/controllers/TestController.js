/**
 * @import { Request } from '@ighx/hex';
 */

import { request, view } from '@ighx/hex';
import Controller from '#controllers/Controller.js';

export default class TestController extends Controller {
  /**
   * @returns {*}
   */
  greet() {
    return {
      message: `Hello ${request().get('name')}!`,
      path: request().path,
      search: request().search,
      query: request().query.all,
      input: request().input.all,
    };
  }

  /**
   * @param {Request} request
   * @returns {*}
   */
  view(request) {
    return view('test', {
      data: {
        title: 'My Test View',
        message: 'This is a test!',
        ...request.all,
      },
    });
  }
}
