/**
 * @import { NetworkInterfaceInfo } from 'node:os';
 */

import { networkInterfaces } from 'node:os';

import { env, HttpServer } from '@ighx/hex';

import app from '#bootstrap/app.js';

Error.stackTraceLimit = 50;

const port = env('APP_PORT', 8000);
const mode = env('APP_ENV', 'local');
const restarted = env('RESTARTED') === 'true';

new HttpServer(app).listen(port, () => {
  let ipAddress;

  for (const info of /** @type {NetworkInterfaceInfo[][]} */ (Object.values(networkInterfaces()).filter(Boolean))) {
    for (const alias of info) {
      if (alias.family == 'IPv4' && !alias.internal) {
        ipAddress = alias.address;
        break;
      }
    }
  }

  console.log();
  console.log('\x1b[32m✓\x1b[0m Server running');
  console.log('\x1b[36m%s\x1b[0m', `  → Local:   http://localhost:${port}`);

  if (!!ipAddress)
    console.log('\x1b[36m%s\x1b[0m', `  → Network: http://${ipAddress}:${port}`);

  console.log();
  console.log('\x1b[90m%s\x1b[0m', `  Environment: ${mode}`);
  console.log();
  console.log('\x1b[33m%s\x1b[0m', '  Watching for changes...');
});

process.env.RESTARTED = 'true';
