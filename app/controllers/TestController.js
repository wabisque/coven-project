/**
 * @import { Request } from '@ighx/hex';
 */

import Controller from '#app/controllers/Controller.js';

export default class TestController extends Controller {
  /**
   * @param {Request} request
   * @returns {*}
   */
  test(request) {
    return {
      message: `Hello ${request.get('name')}!`,
      query: request.query.all(),
      input: request.input.all(),
    };
  }
}
