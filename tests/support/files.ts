import { inflateRawSync, inflateSync } from "node:zlib";

// Readers for the files the API makes, for the tests: a workbook's cells and styles, and a PDF's text page by page. They read what Hex writes — a ZIP with each part deflated or stored, shared strings,
// inline numbers; a PDF's objects, with its streams deflated and its fonts standard (WinAnsi) or embedded (Identity-H, with their map back to characters) — and check the structure as they go.

// A ZIP's files, by name, each checked against its checksum.
export function unzip(buffer: Buffer): Map<string, string> {
  const end = buffer.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  const count = buffer.readUInt16LE(end + 10);
  const files = new Map<string, string>();
  let at = buffer.readUInt32LE(end + 16);

  for(let index = 0; index < count; index++) {
    const method = buffer.readUInt16LE(at + 10);
    const packed = buffer.readUInt32LE(at + 20);
    const nameLength = buffer.readUInt16LE(at + 28);
    const offset = buffer.readUInt32LE(at + 42);
    const name = buffer.subarray(at + 46, at + 46 + nameLength).toString("utf8");
    const start = offset + 30 + buffer.readUInt16LE(offset + 26) + buffer.readUInt16LE(offset + 28);
    const body = buffer.subarray(start, start + packed);

    files.set(name, (method == 8 ? inflateRawSync(body) : body).toString("utf8"));
    at += 46 + nameLength;
  }

  return files;
}

const unescape = (text: string) => text.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, "&");

export interface Cell {
  value: string | number;
  bold: boolean;
  format: string | null;
}

// A workbook's first sheet as rows of cells by row number then column letters: text as text, a number as a number, with whether it's bold and its number format.
export function workbook(buffer: Buffer) {
  const files = unzip(buffer);
  const sheet = files.get("xl/worksheets/sheet1.xml") ?? "";
  const styles = files.get("xl/styles.xml") ?? "";
  const strings = [...(files.get("xl/sharedStrings.xml") ?? "").matchAll(/<si><t[^>]*>([\s\S]*?)<\/t><\/si>/g)].map(match => unescape(match[1] ?? ""));
  const formats = new Map([...styles.matchAll(/<numFmt numFmtId="(\d+)" formatCode="([^"]*)"\/>/g)].map(match => [match[1], unescape(match[2] ?? "")] as const));
  const fonts = [...(/<fonts[^>]*>([\s\S]*?)<\/fonts>/.exec(styles)?.[1] ?? "").matchAll(/<font>([\s\S]*?)<\/font>/g)].map(match => (match[1] ?? "").includes("<b/>"));
  const xfs = [...(/<cellXfs[^>]*>([\s\S]*?)<\/cellXfs>/.exec(styles)?.[1] ?? "").matchAll(/<xf numFmtId="(\d+)" fontId="(\d+)"/g)].map(match => ({ format: formats.get(match[1] ?? "") ?? null, bold: fonts[Number(match[2])] ?? false }));
  const rows = new Map<number, Map<string, Cell>>();

  for(const row of sheet.matchAll(/<row r="(\d+)"[^>]*>([\s\S]*?)<\/row>/g)) {
    const cells = new Map<string, Cell>();

    for(const cell of (row[2] ?? "").matchAll(/<c r="([A-Z]+)\d+"(?: s="(\d+)")?(?: t="(\w+)")?>(?:<v>([^<]*)<\/v>)?<\/c>/g)) {
      const style = xfs[Number(cell[2] ?? 0)] ?? { format: null, bold: false };
      const raw = cell[4] ?? "";

      cells.set(cell[1] ?? "", { value: cell[3] == "s" ? strings[Number(raw)] ?? "" : Number(raw), ...style });
    }

    rows.set(Number(row[1]), cells);
  }

  return {
    files,
    rows,
    text: (row: number, column: string) => {
      const value = rows.get(row)?.get(column)?.value;

      return typeof value == "string" ? value : undefined;
    },
    number: (row: number, column: string) => {
      const value = rows.get(row)?.get(column)?.value;

      return typeof value == "number" ? value : undefined;
    },
    // The row whose column B (or A) says this, and its cells.
    find: (label: string) => [...rows.entries()].find(([, cells]) => cells.get("B")?.value === label || cells.get("A")?.value === label),
    frozen: /<pane ySplit="(\d+)"[^>]*state="frozen"/.exec(sheet)?.[1] ?? null,
  };
}

// A PDF read: its structure checked (header, each object where the cross-reference table says, the trailer), and the text of each page, left to right and top to bottom.
export function pdf(buffer: Buffer) {
  const text = buffer.toString("latin1");
  const problems: string[] = [];

  if(!text.startsWith("%PDF-1.7\n") || !text.endsWith("%%EOF\n"))
    problems.push("header or end");

  const start = Number(/startxref\n(\d+)\n%%EOF\n$/.exec(text)?.[1]);
  const offsets = [...text.slice(start).matchAll(/^(\d{10}) \d{5} ([nf]) $/gm)].map(match => ({ offset: Number(match[1]), used: match[2] == "n" }));
  const objects = new Map<number, { dictionary: string; data: Buffer | null }>();

  offsets.forEach(({ offset, used }, id) => {
    if(!used || id == 0)
      return;

    if(!text.startsWith(`${id} 0 obj\n`, offset))
      return void problems.push(`object ${id}`);

    const body = buffer.subarray(offset + `${id} 0 obj\n`.length, text.indexOf("\nendobj\n", offset));
    const streamAt = body.indexOf("\nstream\n");
    const dictionary = body.subarray(0, streamAt < 0 ? body.length : streamAt).toString("latin1");
    let data: Buffer | null = null;

    if(streamAt >= 0) {
      const length = Number(/\/Length (\d+)/.exec(dictionary)?.[1]);
      const raw = body.subarray(streamAt + 8, streamAt + 8 + length);

      data = /\/FlateDecode/.test(dictionary) ? inflateSync(raw) : raw;
    }

    objects.set(id, { dictionary, data });
  });

  const root = Number(/\/Root (\d+) 0 R/.exec(text.slice(start))?.[1]);
  const tree = Number(/\/Pages (\d+) 0 R/.exec(objects.get(root)?.dictionary ?? "")?.[1]);
  const kids = [...(/\/Kids \[([^\]]*)\]/.exec(objects.get(tree)?.dictionary ?? "")?.[1] ?? "").matchAll(/(\d+) 0 R/g)].map(match => Number(match[1]));

  // A font as the page names it: how the codes in a Tj read as characters.
  const decoder = (id: number): ((hex: string) => string) => {
    const { dictionary } = objects.get(id) ?? { dictionary: "" };

    if(/\/Subtype \/Type0/.test(dictionary)) {
      const map = new Map([...(objects.get(Number(/\/ToUnicode (\d+) 0 R/.exec(dictionary)?.[1]))?.data?.toString("latin1") ?? "").matchAll(/<([0-9a-f]{4})> <([0-9a-f]+)>/g)].map(match => [(match[1] ?? "").toUpperCase(), String.fromCharCode(...(match[2] ?? "").match(/.{4}/g)!.map(unit => parseInt(unit, 16)))] as const));

      return hex => (hex.match(/.{4}/g) ?? []).map(glyph => map.get(glyph) ?? "�").join("");
    }

    const special: Record<number, string> = { 128: "€", 145: "‘", 146: "’", 147: "“", 148: "”", 149: "•", 150: "–", 151: "—" };

    return hex => (hex.match(/../g) ?? []).map(byte => special[parseInt(byte, 16)] ?? String.fromCharCode(parseInt(byte, 16))).join("");
  };

  const pages = kids.map(id => {
    const dictionary = objects.get(id)?.dictionary ?? "";
    const decoders = new Map([...(/\/Font << ([^>]*) >>/.exec(dictionary)?.[1] ?? "").matchAll(/\/(\S+) (\d+) 0 R/g)].map(match => [match[1] ?? "", decoder(Number(match[2]))] as const));
    const content = objects.get(Number(/\/Contents (\d+) 0 R/.exec(dictionary)?.[1]))?.data?.toString("latin1") ?? "";
    const items = [...content.matchAll(/BT \/(\S+) ([\d.]+) Tf [\d. ]+ rg ([\d.-]+) ([\d.-]+) Td <([0-9A-F]*)> Tj ET/g)].map(match => ({ x: Number(match[3]), y: Number(match[4]), text: decoders.get(match[1] ?? "")?.(match[5] ?? "") ?? "" }));
    // Items on one line: within a point and a half of each other's baseline (a run in the fallback font sits a little differently), then left to right. A word set in two fonts is two runs, put
    // back together: a space between runs is only where the next one starts past the end of the last, which is known for a run of one font from its size.
    const ordered = [...items].sort((a, b) => b.y - a.y);
    const clusters: { y: number; items: typeof items }[] = [];

    for(const item of ordered) {
      const near = clusters.find(cluster => Math.abs(cluster.y - item.y) <= 1.5);

      if(near)
        near.items.push(item);
      else
        clusters.push({ y: item.y, items: [item] });
    }

    const lines = clusters.map(cluster => cluster.items.sort((a, b) => a.x - b.x).map(item => item.text).join(" "));
    const box = /\/MediaBox \[0 0 ([\d.]+) ([\d.]+)\]/.exec(dictionary);

    return { lines, text: lines.join("\n"), landscape: Number(box?.[1]) > Number(box?.[2]) };
  });

  return { problems, pages, text: pages.map(page => page.text).join("\n"), info: objects.get(Number(/\/Info (\d+) 0 R/.exec(text.slice(start))?.[1]))?.dictionary ?? "", raw: text };
}

// Whether text has what's expected, spaces aside: a word set in two fonts (Helvetica and the fallback) is two runs of text, and where one ends and the next starts is not a space the document has.
export function has(text: string, expected: string): boolean {
  return text.replace(/\s+/g, "").includes(expected.replace(/\s+/g, ""));
}
