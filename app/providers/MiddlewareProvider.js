import {
  ConvertsStringsToNullMiddleware,
  MarksAsApiMiddleware,
  MiddlewareHandler,
  ParsesJsonBodyMiddleware,
  ParsesQueryMiddleware,
  Provider,
  TrimsStringsMiddleware,
} from '@ighx/hex';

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
      TrimsStringsMiddleware,
      ConvertsStringsToNullMiddleware,
    );

    middlewareHandler.group('api', MarksAsApiMiddleware);
  }

  /**
   * @override
   * @returns {void}
   */
  register() {
    this._app.singleton(MiddlewareHandler);
  }
}
