import { config, Provider } from '@ighx/hex';

export default class ApplicationProvider extends Provider {
  override async boot(): Promise<void> {
    if (config('app.debug', false))
      Error.stackTraceLimit = 20;
  }
}
