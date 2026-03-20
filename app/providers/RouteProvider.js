import { Provider, RouteFacade, Router } from '@ighx/hex';
import api from '#routes/api.js';
import web from '#routes/web.js';

export default class RouteProvider extends Provider {
  /**
   * @override
   * @returns {Promise<void>}
   */
  async boot() {
    RouteFacade.prefix('api').group(api);
    RouteFacade.group(web);
  }

  /**
   * @override
   * @returns {void}
   */
  register() {
    this._app.singleton(Router, () => new Router());
  }
}
