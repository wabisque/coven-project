/**
 * @import { Request } from '@ighx/hex';
 */

import Controller from './Controller.js';

export default class TestController extends Controller {
  /**
   * @param {Request} request
   * @returns {*}
   */
  test(request) {
    return { message: `Hello ${request.params.get('name')}!` };
  }
}
