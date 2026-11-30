// The questions `coven new` asks, with nothing to install: a line of text, one choice from a list, several, and yes or no. Each draws on a terminal as it goes (arrow keys, space, enter), and is
// given its `input` and `output` so a test can type into it. Control-C ends the program as it should.
import { emitKeypressEvents } from "node:readline";

const CSI = "\x1b[";
const dim = text => `${CSI}2m${text}${CSI}22m`;
const bold = text => `${CSI}1m${text}${CSI}22m`;
const cyan = text => `${CSI}36m${text}${CSI}39m`;
const green = text => `${CSI}32m${text}${CSI}39m`;

// What a prompt reads keys from: raw mode on a terminal, keypress events either way.
function keys(input, onKey) {
  emitKeypressEvents(input);
  input.setRawMode?.(true);
  input.resume();

  const listener = (text, key) => {
    if(key?.ctrl && key.name == "c") {
      input.setRawMode?.(false);
      process.exit(130);
    }

    onKey(text, key ?? {});
  };

  input.on("keypress", listener);

  return () => {
    input.off("keypress", listener);
    input.setRawMode?.(false);
    input.pause();
  };
}

// Draws lines, replacing the ones drawn before.
function screen(output) {
  let drawn = 0;

  return {
    draw(lines) {
      if(drawn)
        output.write(`${CSI}${drawn}A${CSI}0J`);

      output.write(`${lines.join("\n")}\n`);
      drawn = lines.length;
    },
    settle(lines) {
      if(drawn)
        output.write(`${CSI}${drawn}A${CSI}0J`);

      output.write(`${lines.join("\n")}\n`);
      drawn = 0;
    },
  };
}

// A line of text, with a default shown and used when nothing's typed; `check` returns a message for what isn't acceptable, which is shown and asked again.
export function text(question, { initial = "", check = () => null, input = process.stdin, output = process.stdout } = {}) {
  return new Promise(resolve => {
    const view = screen(output);
    let value = "";
    let problem = null;
    const lines = () => [`${cyan("◆")} ${bold(question)}`, `${dim("│")} ${value || dim(initial)}${CSI}7m ${CSI}27m`, ...problem ? [`${dim("│")} ${CSI}31m${problem}${CSI}39m`] : []];
    const stop = keys(input, (character, key) => {
      if(key.name == "return") {
        const answer = value || initial;

        problem = check(answer);

        if(problem)
          return view.draw(lines());

        stop();
        view.settle([`${green("◇")} ${question}`, `${dim("│")} ${answer}`]);

        return resolve(answer);
      }

      if(key.name == "backspace")
        value = value.slice(0, -1);
      else if(character && !key.ctrl && !key.meta && character >= " ")
        value += character;

      problem = null;
      view.draw(lines());
    });

    view.draw(lines());
  });
}

// One of a list: `options` are { value, label, hint }; the arrows move, enter chooses. Answers its value.
export function select(question, options, { initial = 0, input = process.stdin, output = process.stdout } = {}) {
  return new Promise(resolve => {
    const view = screen(output);
    let at = initial;
    const lines = () => [
      `${cyan("◆")} ${bold(question)}`,
      ...options.map((option, index) => `${dim("│")} ${index == at ? cyan("●") : dim("○")} ${index == at ? option.label : dim(option.label)}`),
      `${dim("│")} ${dim(options[at]?.hint ?? "")}`,
    ];
    const stop = keys(input, (_, key) => {
      if(key.name == "up" || key.name == "k")
        at = (at + options.length - 1) % options.length;
      else if(key.name == "down" || key.name == "j")
        at = (at + 1) % options.length;
      else if(key.name == "return") {
        stop();
        view.settle([`${green("◇")} ${question}`, `${dim("│")} ${options[at].label}`]);

        return resolve(options[at].value);
      }

      view.draw(lines());
    });

    view.draw(lines());
  });
}

// Any of a list (maybe none): space toggles the one the arrows are on, enter takes what's ticked. Answers their values, in the list's order. An option may be `disabled` (a reason, shown) and so can't
// be ticked.
export function multiselect(question, options, { initial = [], input = process.stdin, output = process.stdout } = {}) {
  return new Promise(resolve => {
    const view = screen(output);
    const ticked = new Set(initial);
    let at = 0;
    const lines = () => [
      `${cyan("◆")} ${bold(question)} ${dim("(space ticks, enter goes on)")}`,
      ...options.map((option, index) => `${dim("│")} ${option.disabled ? dim("▪") : ticked.has(option.value) ? green("◼") : dim("◻")} ${index == at ? cyan(option.label) : option.disabled ? dim(option.label) : option.label}${option.disabled ? dim(` — ${option.disabled}`) : ""}`),
      `${dim("│")} ${dim(options[at]?.hint ?? "")}`,
    ];
    const stop = keys(input, (_, key) => {
      if(key.name == "up" || key.name == "k")
        at = (at + options.length - 1) % options.length;
      else if(key.name == "down" || key.name == "j")
        at = (at + 1) % options.length;
      else if(key.name == "space" && !options[at]?.disabled)
        ticked.has(options[at].value) ? ticked.delete(options[at].value) : ticked.add(options[at].value);
      else if(key.name == "return") {
        stop();

        const chosen = options.filter(option => ticked.has(option.value) && !option.disabled);

        view.settle([`${green("◇")} ${question}`, `${dim("│")} ${chosen.length ? chosen.map(option => option.label).join(", ") : dim("none")}`]);

        return resolve(chosen.map(option => option.value));
      }

      view.draw(lines());
    });

    view.draw(lines());
  });
}

// Yes or no: y, n or the arrows, enter; the default is the one lit first.
export function confirm(question, { initial = true, input = process.stdin, output = process.stdout } = {}) {
  return new Promise(resolve => {
    const view = screen(output);
    let yes = initial;
    const lines = () => [`${cyan("◆")} ${bold(question)}`, `${dim("│")} ${yes ? cyan("● Yes") : dim("○ Yes")} ${dim("/")} ${yes ? dim("○ No") : cyan("● No")}`];
    const stop = keys(input, (character, key) => {
      if(character == "y" || character == "Y")
        yes = true;
      else if(character == "n" || character == "N")
        yes = false;
      else if(key.name == "left" || key.name == "right" || key.name == "up" || key.name == "down" || key.name == "tab")
        yes = !yes;
      else if(key.name == "return") {
        stop();
        view.settle([`${green("◇")} ${question}`, `${dim("│")} ${yes ? "Yes" : "No"}`]);

        return resolve(yes);
      }

      view.draw(lines());
    });

    view.draw(lines());
  });
}
