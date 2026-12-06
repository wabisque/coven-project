// Views: Mana templates rendered on the server. `view("invoices.show", { invoice })` in a controller is `resources/views/invoices/show.mana`, given the data as its props; `this.view("mail.welcome", …)` in a
// Mailable is a mail's body. Change `path` to keep them elsewhere (relative to this project's folder, or absolute).
export default {
  path: "resources/views",
};
