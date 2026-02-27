import { MiddlewareHandler, ParsesJsonBodyMiddleware, ParsesQueryMiddleware, Provider } from '@ighx/hex';

export default class MiddlewareProvider extends Provider {
  /**
   * @override
   * @returns {Promise<void>}
   */
  async boot() {
    const middlewareHandler = this._app.make(MiddlewareHandler);

    middlewareHandler.use(
      ParsesQueryMiddleware,
      ParsesJsonBodyMiddleware,
    );
  }

  /**
   * @override
   * @returns {void}
   */
  register() {
    this._app.singleton(MiddlewareHandler);
  }
}
