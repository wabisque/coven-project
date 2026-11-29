import { Migration } from "@hex-js/hex";
import StarterBooks from "#app/Support/StarterBooks";

// Organisations made before the chart of accounts and the tax rates existed (the books' steps 1 and 2) have neither, and nothing
// would give them one: a new organisation is started by registering, and these were never. Gives each the chart and rates it would
// have been started with, and leaves any that has them alone. In a database with no such organisation — a new one, or the tests' —
// it does nothing; `down()` has nothing to undo, since what it made is the organisation's own books by then.
export default class extends Migration {
  async up() {
    await StarterBooks.backfill();
  }

  async down() {
    // Nothing: the accounts and rates it made may have entries on them, or have been changed.
  }
}
