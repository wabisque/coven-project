import {
  ServiceProvider,
  // @coven:coven-imports
} from "@coven-js/coven";
// @coven:imports

// The app's own services, as Laravel's AppServiceProvider: what register() binds (a service, a controller that needs one) and what boot() sets up once everything's registered —
// policies for the Gate (`Gate.policies(PostPolicy)`), a model's observers, and so on.
export default class AppServiceProvider extends ServiceProvider {
  override register() {
    // @coven:register
  }

  override boot() {
    // @coven:boot
  }
}
