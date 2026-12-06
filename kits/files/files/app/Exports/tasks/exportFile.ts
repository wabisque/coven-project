import Exporter from "#app/Exports/Exporter";
import type { ExportTask } from "#app/Exports/internal";

// What a worker runs to make a file: the sheet in, the file's bytes out. `Exporter.make()` starts it; nothing is booted in a worker, so what it needs from the app (the fonts' files) comes in the task.
export default function(task: ExportTask): Uint8Array {
  if(task.format == "csv")
    return new TextEncoder().encode(Exporter.csv(task.sheet));

  if(task.format == "xlsx")
    return Exporter.workbook(task.sheet, task.author);

  return Exporter.pdf(task.sheet, task.foot, task.author, task.creator, task.fonts);
}
