import { ConvertsStringsToNullMiddleware, HandlesStaticFilesMiddleware, MiddlewareHandler, ParsesJsonBodyMiddleware, ParsesQueryMiddleware, Provider, TrimsStringsMiddleware } from '@ighx/hex';

export default class MiddlewareProvider extends Provider {
  /**
   * @override
   * @returns {Promise<void>}
   */
  async boot() {
    const handler = this._app.make(MiddlewareHandler);

    handler.use(
      HandlesStaticFilesMiddleware,

      ParsesQueryMiddleware,
      ParsesJsonBodyMiddleware,
      TrimsStringsMiddleware,
      ConvertsStringsToNullMiddleware,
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
