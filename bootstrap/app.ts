import { fileURLToPath } from "node:url";
import {
  Application,
  CacheServiceProvider,
  DatabaseServiceProvider,
  HealthServiceProvider,
  LogServiceProvider,
  MailServiceProvider,
  QueueServiceProvider,
  RoutingServiceProvider,
  ScheduleServiceProvider,
  SessionServiceProvider,
  StorageServiceProvider,
  ViewServiceProvider,
  // @coven:coven-imports
} from "@coven-js/coven";
import ErrorServiceProvider from "#app/Providers/ErrorServiceProvider";
import AppServiceProvider from "#app/Providers/AppServiceProvider";
import RouteServiceProvider from "#app/Providers/RouteServiceProvider";
// @coven:imports

// Makes the app, as Laravel's bootstrap/app.php does: its base path this project's folder (where `.env` and config/ are), and its providers. server.ts serves it, coven.ts runs its
// commands, and each test file makes its own. What `coven new` added (a starter kit, an option) is registered here; so is what you add.
export function createApp(): Application {
  return new Application({
    basePath: fileURLToPath(new URL("..", import.meta.url)),
    providers: [
      LogServiceProvider,
      ErrorServiceProvider,
      QueueServiceProvider,
      ScheduleServiceProvider,
      RoutingServiceProvider,
      DatabaseServiceProvider,
      SessionServiceProvider,
      CacheServiceProvider,
      MailServiceProvider,
      StorageServiceProvider,
      HealthServiceProvider,
      ViewServiceProvider,
      // @coven:providers
      AppServiceProvider,
      RouteServiceProvider,
    ],
  });
}
