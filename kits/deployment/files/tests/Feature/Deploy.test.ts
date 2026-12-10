import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { after, test } from "node:test";
import { config } from "@coven-js/coven";
import { createApp } from "#bootstrap/app";

// The deployment files (deploy/, H42) say the same as the app does: each systemd unit runs a command that exists, from one folder, as one user, and waits to stop longer than what it's
// waiting for; nginx passes to the ports the app and the WebSocket server listen on and has the Upgrade a WebSocket needs, and its braces balance; the environment template names every
// setting the configuration reads and its secrets are blank; the scripts parse. What can't be tried here is nginx and systemd themselves: this keeps the files from drifting from the app.
const app = createApp();

await app.boot();

after(() => app.terminate());

const deploy = (name: string) => readFileSync(new URL(`../../deploy/${name}`, import.meta.url), "utf8");
const units = readdirSync(new URL("../../deploy/", import.meta.url)).filter(name => name.endsWith(".service")).sort();
const field = (unit: string, key: string) => unit.match(new RegExp(`^${key}=(.*)$`, "m"))?.[1];

// The commands the app has, as `coven list` says them: the program itself, in the testing environment.
function commands(): Set<string> {
  const text = execFileSync(process.execPath, ["coven.ts", "list"], { cwd: new URL("../../", import.meta.url), env: { ...process.env, APP_ENV: "testing" }, encoding: "utf8" });

  return new Set([...text.matchAll(/^ {2}([a-z:-]+)\s{2,}/gm)].map(match => match[1]!));
}

test("there's a unit for the API, the queue worker, the scheduler{{#if realtime}} and the WebSocket server{{/if}}, and a target that wants them all", () => {
  assert.deepEqual(units, [
    "coven_starter-api.service",
    "coven_starter-queue.service",
    "coven_starter-schedule.service",
    // {{#if realtime}}
    "coven_starter-websockets.service",
    // {{/if}}
  ]);

  const target = deploy("coven_starter.target");

  for(const unit of units)
    assert.ok(target.includes(unit), `${unit} is in coven_starter.target`);
});

test("each unit runs one folder, as one user, with the production environment, restarted when it ends", () => {
  for(const name of units) {
    const unit = deploy(name);

    assert.equal(field(unit, "User"), "coven_starter", name);
    assert.equal(field(unit, "WorkingDirectory"), "/srv/coven_starter/api/current", name);
    assert.equal(field(unit, "Environment"), "APP_ENV=production", name);
    assert.equal(field(unit, "Restart"), "always", name);
    assert.equal(field(unit, "KillSignal"), "SIGTERM", name);
    assert.match(unit, /PartOf=coven_starter\.target/, name);
    assert.match(unit, /WantedBy=coven_starter\.target/, name);
    assert.match(unit, /NoNewPrivileges=true/, name);
    assert.match(unit, /ReadWritePaths=\/srv\/coven_starter\/api\/shared/, name);
  }
});

test("every ExecStart is `node` and a file or a command that exists in the app", () => {
  const known = commands();

  for(const name of units) {
    const [, file = "", command] = field(deploy(name), "ExecStart")!.match(/^\/usr\/bin\/node (\S+)(?: (\S+))?/) ?? [];

    assert.ok(statSync(new URL(`../../${file}`, import.meta.url)).isFile(), `${name}: ${file} is a file`);

    if(command)
      assert.ok(known.has(command), `${name}: \`coven ${command}\` is a command`);
  }
});

test("a unit waits to stop longer than what it's waiting for: the API than its shutdown timeout, the queue worker than its longest job, the scheduler than a task", () => {
  const seconds = (name: string) => Number(field(deploy(name), "TimeoutStopSec"));

  assert.ok(seconds("coven_starter-api.service") * 1000 > config("http.timeouts.shutdown"), "the API's TimeoutStopSec is past HTTP_SHUTDOWN_TIMEOUT");
  assert.ok(seconds("coven_starter-queue.service") >= 90, "the queue worker's is past a job's 60-second timeout");
  assert.ok(seconds("coven_starter-schedule.service") >= 120);
  // {{#if realtime}}
  assert.ok(seconds("coven_starter-websockets.service") >= 10);
  // {{/if}}
});

test("nginx passes to the ports the app listens on{{#if realtime}}, with what a WebSocket needs{{/if}}, and its braces balance", () => {
  const nginx = deploy("nginx.conf");
  const port = (upstream: string) => nginx.match(new RegExp(`upstream ${upstream} \\{\\s*server 127\\.0\\.0\\.1:(\\d+)`))?.[1];

  assert.equal(Number(port("coven_starter_api")), config("app.port"), "the API's port");
  // {{#if realtime}}
  assert.equal(Number(port("coven_starter_ws")), config("broadcasting.connections.websockets.port"), "the WebSocket server's port");
  assert.match(nginx, /location \/ws \{[^}]*proxy_set_header Upgrade \$http_upgrade;[^}]*proxy_set_header Connection \$connection_upgrade;/s);
  // {{/if}}
  assert.match(nginx, /proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;/);
  assert.match(nginx, /proxy_set_header X-Request-Id \$request_id;/);
  assert.match(nginx, /location = \/up/);
  assert.match(nginx, /location = \/health/);
  assert.match(nginx, /return 301 https:/);
  assert.equal([...nginx.replace(/#.*$/gm, "").matchAll(/\{/g)].length, [...nginx.replace(/#.*$/gm, "").matchAll(/\}/g)].length, "braces balance");
  assert.ok(!/^\s*add_header .*\n(?=[\s\S]*location \/api\/)/m.test(nginx.slice(0, nginx.indexOf("location /api/"))), "no add_header ahead of the proxied locations, which would repeat the API's own headers");
});

test("the environment template names every variable the configuration reads, and leaves the secrets blank", () => {
  const template = deploy("env.production.example");
  const names = new Set([...template.matchAll(/^([A-Z_]+)=/gm)].map(match => match[1]!));
  const read = new Set<string>();

  for(const file of readdirSync(new URL("../../config/", import.meta.url)).filter(name => name.endsWith(".ts") && !name.endsWith(".d.ts")))
    for(const match of readFileSync(new URL(`../../config/${file}`, import.meta.url), "utf8").matchAll(/env\("([A-Z_]+)"/g))
      read.add(match[1]!);

  // What has a good default, or is for development, a test or one provider only.
  const optional = new Set(["APP_NAME", "CACHE_PREFIX", "DB_CONNECTION", "SESSION_COOKIE", "SESSION_DOMAIN", "SESSION_EXPIRE_ON_CLOSE", "QUEUE_RETRY_AFTER", "LOG_DAILY_DAYS", "LOG_SLOW_REQUESTS", "MAIL_ENCRYPTION", "MAIL_TIMEOUT", "MAIL_LOCAL_DOMAIN", "MAIL_VERIFY_PEER", "BROADCAST_KEY", "BROADCAST_SECRET", "BROADCAST_HOST", "BROADCAST_PUBLISH_URL", "BROADCAST_ACTIVITY_TIMEOUT", "MAX_BODY_BYTES", "UPLOAD_MAX_BYTES", "UPLOAD_MEMORY_BYTES", "UPLOAD_MAX_FILES", "FILESYSTEM_DISK", "AWS_BUCKET", "AWS_DEFAULT_REGION", "AWS_ACCESS_KEY_ID", "AWS_SECRET_ACCESS_KEY", "AWS_ENDPOINT", "HTTP_HEADERS_TIMEOUT", "HTTP_REQUEST_TIMEOUT", "HTTP_KEEP_ALIVE_TIMEOUT", "HTTP_SHUTDOWN_TIMEOUT"]);

  for(const name of read)
    assert.ok(names.has(name) || optional.has(name), `${name} is read by the configuration, and is neither in deploy/env.production.example nor known to be optional`);

  for(const secret of ["APP_KEY", "DB_PASSWORD", "MAIL_PASSWORD", "HEALTH_TOKEN"])
    assert.match(template, new RegExp(`^${secret}=$`, "m"), `${secret} is blank in the template`);

  assert.match(template, /^APP_ENV=production$/m);
  assert.match(template, /^APP_DEBUG=false$/m);
  assert.match(template, /^SESSION_SECURE_COOKIE=true$/m);
  assert.match(template, /^TRUSTED_PROXIES=loopback$/m);
  assert.match(template, /^APP_HOST=127\.0\.0\.1$/m);
});

test("the MySQL setup makes the database the app names, utf8mb4, and a user with a password to change", () => {
  const sql = deploy("mysql.sql");

  assert.match(sql, /CREATE DATABASE IF NOT EXISTS coven_starter CHARACTER SET utf8mb4/);
  assert.match(sql, /GRANT ALL PRIVILEGES ON coven_starter\.\* TO 'coven_starter'@'127\.0\.0\.1'/);
  assert.match(sql, /IDENTIFIED BY 'CHANGE-ME'/);
  assert.doesNotMatch(sql, /ON \*\.\*/, "no right on every database");
});

test("the scripts are executable bash, stop at the first failure, and never print what's secret", () => {
  for(const name of ["deploy.sh", "build-release.sh"]) {
    const script = deploy(name);

    assert.match(script, /^#!\/usr\/bin\/env bash/, name);
    assert.match(script, /^set -euo pipefail$/m, name);
    assert.ok((statSync(new URL(`../../deploy/${name}`, import.meta.url)).mode & 0o111) != 0, `${name} is executable`);
    assert.doesNotMatch(script, /cat [^\n]*\.env|\$\{?(APP_KEY|DB_PASSWORD|MAIL_PASSWORD|HEALTH_TOKEN)/, name);
    // `$name…` would be read as one name in some locales.
    assert.doesNotMatch(script, /\$[A-Za-z_]+…/, `${name}: a variable followed by … must be braced`);
  }
});
