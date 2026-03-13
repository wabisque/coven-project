/**
 * @import { Request } from '@ighx/hex';
 */

import { view } from "@ighx/hex";

import Controller from "#controllers/Controller.js";

export default class TestController extends Controller {
  /**
   * @param {Request} request
   * @returns {*}
   */
  greet(request) {
    return {
      message: `Hello ${request.get("name")}!`,
      query: request.query.all(),
      input: request.input.all(),
    };
  }

  /**
   * @param {Request} request
   * @returns {Promise<*>}
   */
  async view(request) {
    return await view("test", {
      title: "My Test View",
      message: "This is a test!",
      ...request.all(),
    });
  }
}
