import type { StoredNotification } from "@coven-js/coven";
import { JsonResource } from "@coven-js/coven";

// A notification in the signed-in user's inbox: what it was, what it says — the JSON its class kept, `message` among it — and whether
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
