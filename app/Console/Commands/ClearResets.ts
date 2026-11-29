import { Command, config, DB } from "@hex-js/hex";

// `auth:clear-resets` (H30), as Laravel's: deletes the password reset tokens whose time has gone by (60 minutes, `config/auth.ts`) — each
// was dead already, and a request for another link replaces it, so these are only the ones nobody used. Scheduled every fifteen
// minutes in routes/console.ts.
export default class ClearResets extends Command.signature("auth:clear-resets") {
  override readonly description = "Delete the password reset tokens that have expired";

  async handle() {
    const minutes = Number(config("auth.passwords.users.expire", 60));
    const oldest = new Date(Date.now() - minutes * 60_000).toISOString().slice(0, 19).replace("T", " ");
    const deleted = await DB.table("password_reset_tokens").where("created_at", "<", oldest).delete();

    this.info(`Deleted ${deleted} expired reset ${deleted == 1 ? "token" : "tokens"}.`);

    return 0;
  }
}
