import { Provider, RouteFacade, Router } from '@ighx/hex';

import api from '#routes/api.js';
import web from '#routes/web.js';

export default class RouteProvider extends Provider {
  /**
   * @override
   * @returns {Promise<void>}
   */
  async boot() {
    RouteFacade.group({}, web);
    RouteFacade.middleware('api').prefix('api').group(api);
  }

  /**
   * @override
   * @returns {void}
   */
  register() {
    this._app.singleton(Router, (app) => new Router());
  }
}
