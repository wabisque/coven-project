import { env, HttpServer } from '@ighx/hex';
import app from '#bootstrap/app.js';

const port = env('APP_PORT', 8000);

new HttpServer(app).listen(
  port,
  () => console.log(`Server running at http://localhost:${port}`),
);
