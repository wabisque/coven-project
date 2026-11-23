import { ServiceProvider } from "@hex-js/hex";

// The app's own services, as Laravel's AppServiceProvider: what register() binds, the factories making them
// once boot() has loaded the configuration. Nothing yet.
export default class AppServiceProvider extends ServiceProvider {
  override register() {}

  override boot() {}
}
