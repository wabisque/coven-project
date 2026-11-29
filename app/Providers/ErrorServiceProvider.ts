import { config, ErrorHandler, LogManager, ModelNotFoundError, Response, ServiceProvider } from "@hex-js/hex";
import { modelWords } from "#app/Support/internal";

// How the API words an error (H5), as Laravel's app does in its exception handler: what a query couldn't find is "That invoice isn't there." (404), which
// Ledger shows as it is, not "No query results for model [Invoice] 12." The rest is the default handler's: reported to the log, 500s with details when debugging.
export default class ErrorServiceProvider extends ServiceProvider {
  override register() {
    const app = this.app;

    app.singleton(ErrorHandler, () => new ErrorHandler({
      debug: config("app.debug") === true,
      log: (error, context) => app.make(LogManager).channel().error(error instanceof Error ? error : String(error), context),
    }).renderable(ModelNotFoundError, (error) => Response.json({ message: `That ${modelWords(error.model)} isn't there.` }, 404)));
  }
}
