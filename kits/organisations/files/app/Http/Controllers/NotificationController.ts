import type { Request } from "@coven-js/coven";
import { Notifications, Response } from "@coven-js/coven";
import NotificationResource from "#app/Http/Resources/NotificationResource";
import { MOST_NOTIFICATIONS_PER_PAGE, notificationNotFound, signedIn } from "#app/Http/internal";

// The signed-in user's notifications: what the app has told them, newest first, and what's unread, which the app's bell counts.
// They're theirs wherever they work — a user's, not an organisation's — so each is the user's own or not found, as one that isn't there.
export default class NotificationController {
  // A page, `?page=` of `?per_page=` (25, up to 50), only the unread ones with `?unread=1`; `unread` says how many there are in all, whatever
  // page it is, so a request for one notification is a count.
  async index(request: Request) {
    const user = await signedIn(request);
    const perPage = Math.min(MOST_NOTIFICATIONS_PER_PAGE, Math.max(1, request.integer("per_page", 25)));
    const page = Math.max(1, request.integer("page", 1));
    const { notifications, total, unread } = await Notifications.for(user).list({ page, perPage, unread: request.boolean("unread") });

    return Response.json({ notifications: notifications.map((one) => new NotificationResource(one).toArray()), total, unread, page, page_size: perPage });
  }

  // Marks one read. 204, whether it was or not — asking twice is no error — and 404 if it isn't theirs.
  async read(request: Request) {
    const inbox = Notifications.for(await signedIn(request));
    const id = request.route("notification") ?? "";

    if(!await inbox.find(id))
      throw notificationNotFound();

    await inbox.markAsRead(id);

    return Response.noContent();
  }

  // Marks them all read. 204.
  async readAll(request: Request) {
    await Notifications.for(await signedIn(request)).markAllAsRead();

    return Response.noContent();
  }

  async destroy(request: Request) {
    if(!await Notifications.for(await signedIn(request)).delete(request.route("notification") ?? ""))
      throw notificationNotFound();

    return Response.noContent();
  }
}

