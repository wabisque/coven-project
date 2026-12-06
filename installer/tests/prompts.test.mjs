// The prompts, typed into: a terminal that's a pair of streams, keys written to it as a person would press them.
import assert from "node:assert/strict";
import { PassThrough } from "node:stream";
import { test } from "node:test";
import { confirm, multiselect, select, text } from "../lib/prompts.mjs";

function terminal() {
  const input = new PassThrough();
  const output = new PassThrough();
  let written = "";

  input.isTTY = true;
  input.setRawMode = () => input;
  output.isTTY = true;
  output.on("data", chunk => written += chunk);

  // Keys, one at a time with a turn between, as a person types.
  const press = async (...keys) => {
    for(const key of keys) {
      await new Promise(resolve => setImmediate(resolve));
      input.write(key);
    }
  };

  return { input, output, press, seen: () => written.replace(/\x1b\[[0-9;]*[A-Za-z]/g, "") };
}

const DOWN = "\x1b[B";
const UP = "\x1b[A";
const ENTER = "\r";

test("text: what's typed, with the default when nothing is; backspace; a refused answer is asked again", async () => {
  const typed = terminal();
  const first = text("Name?", { ...typed, initial: "fallback" });

  await typed.press(ENTER);
  assert.equal(await first, "fallback");

  const second = terminal();
  const answer = text("Name?", { ...second, check: value => value.length < 3 ? "Three letters at least." : null });

  await second.press("a", "b", ENTER, "c", ENTER);
  assert.equal(await answer, "abc");
  assert.match(second.seen(), /Three letters at least\./);

  const edited = terminal();
  const fixed = text("Name?", edited);

  await edited.press("x", "y", "z", "\x7f", ENTER);
  assert.equal(await fixed, "xy");
});

test("select: the arrows move and wrap, enter chooses; the first lit is the initial one", async () => {
  const options = [{ value: "none", label: "None" }, { value: "auth", label: "Auth", hint: "Sign in" }, { value: "organisations", label: "Organisations" }];
  const a = terminal();
  const chosen = select("Kit?", options, { ...a, initial: 1 });

  await a.press(ENTER);
  assert.equal(await chosen, "auth");

  const b = terminal();
  const next = select("Kit?", options, { ...b, initial: 1 });

  await b.press(DOWN, ENTER);
  assert.equal(await next, "organisations");

  const c = terminal();
  const wrapped = select("Kit?", options, { ...c, initial: 0 });

  await c.press(UP, ENTER);
  assert.equal(await wrapped, "organisations", "up from the first goes to the last");
  assert.match(b.seen(), /Sign in/, "the hint of the one lit is shown");
});

test("multiselect: space ticks, enter takes what's ticked in the list's order; one that's disabled can't be", async () => {
  const options = [{ value: "realtime", label: "Realtime", disabled: "needs auth" }, { value: "backups", label: "Backups" }, { value: "files", label: "Files" }];
  const a = terminal();
  const answer = multiselect("Which?", options, a);

  await a.press(" ", DOWN, " ", DOWN, " ", ENTER);
  assert.deepEqual(await answer, ["backups", "files"], "the first, which is disabled, wasn't ticked");
  assert.match(a.seen(), /needs auth/);

  const b = terminal();
  const none = multiselect("Which?", options, b);

  await b.press(ENTER);
  assert.deepEqual(await none, []);

  const c = terminal();
  const toggled = multiselect("Which?", options, { ...c, initial: ["files"] });

  await c.press(DOWN, DOWN, " ", ENTER);
  assert.deepEqual(await toggled, [], "a ticked one is unticked by space");
});

test("confirm: y and n, the arrows, enter for the default", async () => {
  const a = terminal();
  const yes = confirm("Sure?", { ...a, initial: false });

  await a.press("y", ENTER);
  assert.equal(await yes, true);

  const b = terminal();
  const no = confirm("Sure?", { ...b, initial: true });

  await b.press("n", ENTER);
  assert.equal(await no, false);

  const c = terminal();
  const kept = confirm("Sure?", { ...c, initial: true });

  await c.press(ENTER);
  assert.equal(await kept, true);

  const d = terminal();
  const flipped = confirm("Sure?", { ...d, initial: true });

  await d.press(DOWN, ENTER);
  assert.equal(await flipped, false);
});
