import { Provider, RouteFacade as Route, Router } from '@ighx/hex';

export default class RouteProvider extends Provider {
  /**
   * @override
   * @returns {Promise<void>}
   */
  async boot() {
    await Route.group({}, import.meta.resolve('#routes/web.js'));
    await Route.prefix('api').group(import.meta.resolve('#routes/api.js'));
  }

  /**
   * @override
   * @returns {void}
   */
  register() {
    this._app.singleton(Router, app => new Router(app));
  }
}

