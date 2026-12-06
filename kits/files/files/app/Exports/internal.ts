import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { config, Pdf } from "@coven-js/coven";
import type { PdfDocument } from "@coven-js/coven";

// A cell of a sheet: text, a number (kept a number in a workbook, so it adds up) or nothing.
export type Cell = string | number | null;

// What's made into a file: a title and what it covers, the columns and the rows, and the file's name (without its extension).
export interface Sheet {
  title: string;
  subtitle: string;
  filename: string;
  columns: readonly string[];
  rows: readonly (readonly Cell[])[];
}

// What a worker is asked to make of a sheet: the format, the sheet, who it's for, the footer a PDF carries, the app's name for its properties, and where the fonts are. A worker has no
// `config()`, so what it needs from the app goes in the task.
export interface ExportTask {
  format: "csv" | "xlsx" | "pdf";
  sheet: Sheet;
  author: string;
  foot: string;
  creator: string;
  fonts: FontFiles | null;
}

// Where the fonts are: the regular one's file and the bold one's, or none. A worker reads the files itself, so it needs no `config()`.
export interface FontFiles {
  regular: string;
  bold: string | null;
}

const BOLD_NAMES: readonly [string, string][] = [["DejaVuSans.ttf", "DejaVuSans-Bold.ttf"], ["NotoSans-Regular.ttf", "NotoSans-Bold.ttf"]];

// What the fonts are, found once.
let found: FontFiles | null | undefined;

export function pdfFontFiles(): FontFiles | null {
  if(found !== undefined)
    return found;

  const given = config("pdf.font");
  const regular = [typeof given == "string" && given ? given : null, ...config("pdf.candidates")].find(path => path !== null && existsSync(path));

  if(!regular)
    return found = null;

  const boldGiven = config("pdf.fontBold");
  const sibling = BOLD_NAMES.map(([plain, bold]) => regular.endsWith(plain) ? join(dirname(regular), bold) : null).find(path => path !== null);
  const bold = [typeof boldGiven == "string" && boldGiven ? boldGiven : null, sibling].find(path => path && existsSync(path));

  return found = { regular, bold: bold ?? null };
}

// A document that can set the letters Helvetica lacks (ɛ, ɔ, ŋ, ₵, accents beyond Latin-1): Helvetica for what it has, the font above for what it lacks (`files` says where, in a worker that has
// no config). With no font found, those letters are question marks — `coven doctor` says so.
export function pdfDocument(options: Parameters<typeof Pdf.document>[0], files: FontFiles | null = pdfFontFiles()): PdfDocument {
  const document = Pdf.document(options);

  if(files)
    document.registerFont("Fallback", { regular: readFileSync(files.regular), ...files.bold ? { bold: readFileSync(files.bold) } : {} }, { fallback: true });

  return document;
}

// Text as HTML: the five characters that mean something in it, escaped.
export function html(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

// A number as a PDF shows it: grouped, to at most two places.
export function shown(value: Cell): string {
  return value === null ? "" : typeof value == "number" ? new Intl.NumberFormat("en", { maximumFractionDigits: 2 }).format(value) : value;
}
