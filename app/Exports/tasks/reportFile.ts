import ReportFiles from "#app/Exports/ReportFiles";
import type { ReportFileTask } from "#app/Exports/internal";

// What a worker runs to make a report's file (H45): the sheet in, the file's bytes out. `ReportFiles.make()` starts it; nothing is booted in a worker, so
// what it needs from the app (the fonts' files) comes in the task.
export default function(task: ReportFileTask): Uint8Array {
  if(task.format == "csv")
    return new TextEncoder().encode(ReportFiles.csv(task.sheet));

  if(task.format == "xlsx")
    return ReportFiles.workbook(task.sheet, task.author);

  return ReportFiles.pdf(task.sheet, task.foot, task.author, task.fonts);
}
