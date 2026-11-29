import type { BroadcastManager } from "@hex-js/hex";
import type User from "#app/Models/User";

// Who may listen to which private channel (H38), as Laravel's routes/channels.php: a page asks `POST /api/broadcasting/auth`, which asks
// these. A user's notifications are theirs alone: `private-user.7` is for user 7.
export default function(broadcast: BroadcastManager) {
  broadcast.channel("user.{id}", (user: User, id) => String(user.id) === id);
}
