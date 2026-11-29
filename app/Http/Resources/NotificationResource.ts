import type { StoredNotification } from "@hex-js/hex";
import { JsonResource } from "@hex-js/hex";

// A notification in the signed-in user's inbox (H32): what it was, what it says — the JSON its class kept, `message` among it — and whether
// and when it was read. Never anyone else's.
export default class NotificationResource extends JsonResource<StoredNotification> {
  override toArray() {
    const notification = this.resource;

    return {
      id: notification.id,
      type: notification.type,
      data: notification.data,
      read_at: notification.readAt?.toISOString() ?? null,
      created_at: notification.createdAt.toISOString(),
    };
  }
}
