import { STATUS_CODES } from 'node:http';
import { ErrorHandler, HttpError, JsonResponse, Provider, ViewResponse } from '@ighx/hex';

export default class ErrorProvider extends Provider {
  override async boot(): Promise<void> {
    const handler = this.app.make(ErrorHandler);

    handler.renderable(HttpError, (error, request) => {
      if (request.isAjax)
        return new JsonResponse({ message: error.message }, { status: error.status });

      return new ViewResponse('errors.general', {
        data: {
          error,
          status: error.status,
          label: STATUS_CODES[error.status] ?? 'Error',
        },
        status: error.status,
      });
    });
  }

  override register(): void {
    this.app.singleton(ErrorHandler, app => new ErrorHandler(app));
  }
}
