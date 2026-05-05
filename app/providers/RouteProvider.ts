import { Provider, RouteFacade, Router } from '@ighx/hex';
import api from '#routes/api.js';
import web from '#routes/web.js';

export default class RouteProvider extends Provider {
  override async boot(): Promise<void> {
    RouteFacade.prefix('api').group(api);
    RouteFacade.group(web);
  }

  override register(): void {
    this.app.singleton(Router, () => new Router());
  }
}
