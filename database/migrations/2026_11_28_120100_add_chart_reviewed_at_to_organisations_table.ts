import { Migration, Schema } from "@hex-js/hex";

// When an organisation's owner or an admin looked through the chart it started from (G10): the dashboard checklist's
// "Review your chart of accounts" step is done once it's set. An organisation started with the sample books has it.
export default class extends Migration {
  async up() {
    await Schema.table("organisations", (table) => {
      table.timestamp("chart_reviewed_at").nullable();
    });
  }

  async down() {
    await Schema.table("organisations", (table) => {
      table.dropColumn("chart_reviewed_at");
    });
  }
}
