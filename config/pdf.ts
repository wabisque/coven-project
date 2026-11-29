import { env } from "@hex-js/hex";

// The PDFs the API makes (H43): invoices, credit notes and reports. Helvetica, which every viewer has, has no ɛ, ɔ or ŋ (Ewe and Akan names) and no ₵, which would print as "?". A TrueType
// font file (.ttf) set here, or found on the server (Debian's `fonts-dejavu-core`: `apt-get install fonts-dejavu-core`; Noto), sets what Helvetica lacks — only the letters a
// document uses are put in it. Hex ships no font: PDF_FONT and PDF_FONT_BOLD name the files if they're somewhere else. `hex doctor` warns when none is found.
export default {
  font: env("PDF_FONT", null),
  fontBold: env("PDF_FONT_BOLD", null),
  // Where a font is looked for when PDF_FONT doesn't name one: Debian's `fonts-dejavu-core` and Noto's, then the Mac's, for developing.
  candidates: [
    "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
    "/usr/share/fonts/truetype/noto/NotoSans-Regular.ttf",
    "/usr/share/fonts/noto/NotoSans-Regular.ttf",
    "/Library/Fonts/Arial Unicode.ttf",
    "/System/Library/Fonts/Supplemental/Arial Unicode.ttf",
  ],
};
