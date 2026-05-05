import { ConvertsEmptyStringsToNullMiddleware, HandlesStaticFilesMiddleware, MiddlewareHandler, ParsesJsonBodyMiddleware, ParsesQueryMiddleware, Provider, TrimsStringsMiddleware } from '@ighx/hex';

export default class MiddlewareProvider extends Provider {
  override async boot(): Promise<void> {
    const handler = this.app.make(MiddlewareHandler);

    handler.use(
      HandlesStaticFilesMiddleware,

      ParsesQueryMiddleware,
      ParsesJsonBodyMiddleware,
      TrimsStringsMiddleware,
      ConvertsEmptyStringsToNullMiddleware,
    );
  }

  override register(): void {
    this.app.singleton(MiddlewareHandler);
  }
}
