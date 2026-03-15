import { env } from '@ighx/hex';

export default {
  env: env('NODE_ENV', 'local'),
  name: env('APP_NAME', 'Hex'),
  debug: env('APP_DEBUG', false),
  url: env('APP_URL', 'http://localhost'),
  port: env('APP_PORT', 7777),
};
