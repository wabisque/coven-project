import assert from "node:assert/strict";
import { before, test } from "node:test";
import { inflateRawSync } from "node:zlib";
import Exporter from "#app/Exports/Exporter";
import type { Sheet } from "#app/Exports/internal";
import { createApp } from "#bootstrap/app";

// Files the app makes: a sheet as CSV, an Excel workbook and a PDF, each made on a thread of its own, so the app answers others while a big one is laid out. The app is booted, for the
// configuration the exporter reads (`exports.timeout`, `pdf.font`).
before(() => createApp().boot());

// The files in a zip, by name, as text (an .xlsx is a zip of XML): each local header, then its data, stored or deflated.
function unzip(zip: Buffer): Map<string, string> {
  const files = new Map<string, string>();

  for(let at = 0; zip.readUInt32LE(at) == 0x04034B50;) {
    const method = zip.readUInt16LE(at + 8);
    const size = zip.readUInt32LE(at + 18);
    const name = zip.subarray(at + 30, at + 30 + zip.readUInt16LE(at + 26)).toString();
    const start = at + 30 + zip.readUInt16LE(at + 26) + zip.readUInt16LE(at + 28);
    const data = zip.subarray(start, start + size);

    files.set(name, (method == 8 ? inflateRawSync(data) : data).toString());
    at = start + size;
  }

  return files;
}

const sheet: Sheet = {
  title: "Members",
  subtitle: "Acme · 3 people",
  filename: "members",
  columns: ["Name", "Email", "Score"],
  rows: [["Ama Owusu", "ama@example.test", 12.5], ["Kofi Boateng", "kofi@example.test", 1234.5], ["=HYPERLINK(\"x\")", null, null]],
};
const who = { author: "Ama", foot: "Printed by Ama" };

test("CSV: a byte order mark, the title and what it covers, a blank line, the columns, then the rows, CRLF; a name that would run as a formula is quoted", () => {
  const csv = Exporter.csv(sheet);
  const lines = csv.replace(/^\uFEFF/, "").split("\r\n");

  assert.ok(csv.startsWith("\uFEFF"));
  assert.deepEqual(lines.slice(0, 5), ["Members", "Acme · 3 people", "", "Name,Email,Score", "Ama Owusu,ama@example.test,12.5"]);
  assert.ok(lines.some(line => line.startsWith("\"'=HYPERLINK") || line.startsWith("'=HYPERLINK")), "a formula is made text");
});

test("an Excel workbook: a zip of a worksheet whose numbers are numbers, so they add up", () => {
  const book = Exporter.workbook(sheet, "Ama");
  const files = unzip(book);
  const worksheet = files.get("xl/worksheets/sheet1.xml") ?? "";

  assert.equal(book.subarray(0, 2).toString(), "PK");
  assert.ok(worksheet.includes("<v>12.5</v>") && worksheet.includes("<v>1234.5</v>"), "the scores are numbers");
});

test("a PDF: its title in the document's information, and a PDF's own beginning and end", () => {
  const pdf = Exporter.pdf(sheet, who.foot, who.author, "Acme", null);
  const text = pdf.toString("latin1");

  assert.match(text, /^%PDF-1\.\d/);
  assert.ok(text.trimEnd().endsWith("%%EOF"));
  // Text in a document's information is UTF-16 in coven: "Members".
  assert.ok(text.includes("<FEFF004D0065006D0062006500720073>"), "the title is in its information");
  assert.ok(text.includes("<FEFF00410063006D0065>"), "so is the app that made it");
});

test("make() builds each format on a worker thread and answers its bytes", async () => {
  const csv = await Exporter.make("csv", sheet, who);
  const xlsx = await Exporter.make("xlsx", sheet, who);
  const pdf = await Exporter.make("pdf", sheet, who);

  assert.ok(Buffer.from(csv).toString("utf8").includes("Ama Owusu"));
  assert.equal(Buffer.from(xlsx).subarray(0, 2).toString(), "PK");
  assert.equal(Buffer.from(pdf).subarray(0, 5).toString(), "%PDF-");
});

test("a few thousand rows as a PDF, with this thread free meanwhile: a timer on it ticks through", async () => {
  const many: Sheet = { ...sheet, rows: Array.from({ length: 4000 }, (_, index) => [`Person ${index}`, `person${index}@example.test`, index * 1.25]) };
  let stall = 0;
  let last = performance.now();
  const timer = setInterval(() => {
    stall = Math.max(stall, performance.now() - last - 10);
    last = performance.now();
  }, 10);

  try {
    await Exporter.make("pdf", many, who);
  } finally {
    clearInterval(timer);
  }

  assert.ok(stall < 400, `this thread stalled for ${Math.round(stall)} ms while the PDF was made`);
});
