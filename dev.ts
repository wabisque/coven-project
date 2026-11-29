import { spawn, type ChildProcess } from "node:child_process";
import { createInterface } from "node:readline";

// Everything Ledger's API needs to run, in one terminal (`npm run dev:all`): the server, the queue worker (`queue:work`), the
// scheduler (`schedule:work`), and the WebSocket server (`websockets:start`, H38), each restarted when the code changes, their output side by side, each line headed by which it's from.
// Ctrl+C stops all four, each after what it's doing; one that dies on its own stops the rest, so a broken one isn't missed. In
// production they're four processes under a supervisor, with cron or `schedule:work` for the scheduler — see decisions.md (H28, H30).
const processes: { name: string; args: string[] }[] = [
  { name: "api", args: ["--watch", "server.ts"] },
  { name: "queue", args: ["--watch", "hex.ts", "queue:work", "--sleep=1"] },
  { name: "schedule", args: ["--watch", "hex.ts", "schedule:work"] },
  { name: "websockets", args: ["--watch", "hex.ts", "websockets:start"] },
];
const colours: Record<string, string> = { api: "\x1b[36m", queue: "\x1b[35m", schedule: "\x1b[33m", websockets: "\x1b[32m" };
const width = Math.max(...processes.map(({ name }) => name.length));
const children: ChildProcess[] = [];
let stopping = false;

function stop(code: number) {
  if(stopping)
    return;

  stopping = true;

  for(const child of children)
    child.kill("SIGTERM");

  // What's running gets time to finish; a process that won't is ended.
  setTimeout(() => process.exit(code), 20_000).unref();
}

for(const { name, args } of processes) {
  const child = spawn(process.execPath, args, { stdio: ["ignore", "pipe", "pipe"], env: { ...process.env, FORCE_COLOR: "1" } });
  const head = `${colours[name] ?? ""}${name.padEnd(width)}\x1b[0m |`;

  for(const stream of [child.stdout, child.stderr])
    createInterface({ input: stream }).on("line", (line) => console.log(`${head} ${line}`));

  child.on("exit", (code, signal) => {
    if(!stopping)
      console.log(`${head} ended (${signal ?? `code ${code}`}); stopping the others.`);

    children.splice(children.indexOf(child), 1);

    if(!children.length)
      process.exit(stopping ? 0 : code ?? 1);

    stop(code ?? 1);
  });

  children.push(child);
}

process.on("SIGINT", () => stop(0));
process.on("SIGTERM", () => stop(0));
