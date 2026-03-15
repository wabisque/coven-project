import { config, Provider } from '@ighx/hex';

export default class ApplicationProvider extends Provider {
  /**
   * @override
   * @returns {Promise<void>}
   */
  async boot() {
    if (config('app.debug', false))
      Error.stackTraceLimit = 20;
  }
}
