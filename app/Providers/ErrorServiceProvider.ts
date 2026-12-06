import { config, ErrorHandler, LogManager, ModelNotFoundError, Response, ServiceProvider } from "@coven-js/coven";

// How the API words an error, as Laravel's exception handler does: what a query couldn't find is a 404 "That post isn't there." — not "No query results for model [Post] 12." — and the rest is the
// default handler's: reported to the log, 500s with details only when `app.debug` is on.
export default class ErrorServiceProvider extends ServiceProvider {
  override register() {
    const app = this.app;

    app.singleton(ErrorHandler, () => new ErrorHandler({
      debug: config("app.debug") === true,
      log: (error, context) => app.make(LogManager).channel().error(error instanceof Error ? error : String(error), context),
    }).renderable(ModelNotFoundError, (error) => Response.json({ message: `That ${error.model.replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase()} isn't there.` }, 404)));
  }
}
