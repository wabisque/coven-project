import { Broadcast, Response, Route } from "@hex-js/hex";
import NotificationController from "#app/Http/Controllers/NotificationController";
import AuthenticatedSessionController from "#app/Http/Controllers/Auth/AuthenticatedSessionController";
import ContactController from "#app/Http/Controllers/Organisations/ContactController";
import BillController from "#app/Http/Controllers/Organisations/BillController";
import CreditNoteController from "#app/Http/Controllers/Organisations/CreditNoteController";
import DocumentFileController from "#app/Http/Controllers/Organisations/DocumentFileController";
import ReportFileController from "#app/Http/Controllers/Organisations/ReportFileController";
import DashboardController from "#app/Http/Controllers/Organisations/DashboardController";
import InvoiceController from "#app/Http/Controllers/Organisations/InvoiceController";
import PaymentController from "#app/Http/Controllers/Organisations/PaymentController";
import ReportController from "#app/Http/Controllers/Organisations/ReportController";
import TaxRateController from "#app/Http/Controllers/Organisations/TaxRateController";
import BooksController from "#app/Http/Controllers/Organisations/BooksController";
import OpeningBalanceController from "#app/Http/Controllers/Organisations/OpeningBalanceController";
import EntryController from "#app/Http/Controllers/Organisations/EntryController";
import AccountController from "#app/Http/Controllers/Organisations/AccountController";
import EmailVerificationNotificationController from "#app/Http/Controllers/Auth/EmailVerificationNotificationController";
import InvitationController from "#app/Http/Controllers/Organisations/InvitationController";
import InvitationLinkController from "#app/Http/Controllers/InvitationLinkController";
import MemberController from "#app/Http/Controllers/Organisations/MemberController";
import OrganisationController from "#app/Http/Controllers/Organisations/OrganisationController";
import NewPasswordController from "#app/Http/Controllers/Auth/NewPasswordController";
import PasswordController from "#app/Http/Controllers/PasswordController";
import PasswordResetLinkController from "#app/Http/Controllers/Auth/PasswordResetLinkController";
import ProfileController from "#app/Http/Controllers/ProfileController";
import RegisteredUserController from "#app/Http/Controllers/Auth/RegisteredUserController";
import VerifyEmailController from "#app/Http/Controllers/Auth/VerifyEmailController";
import SettingsController from "#app/Http/Controllers/Organisations/SettingsController";
import UserInvitationController from "#app/Http/Controllers/UserInvitationController";
import UserController from "#app/Http/Controllers/UserController";
import WorkingInController from "#app/Http/Controllers/Organisations/WorkingInController";

// Ledger's API, under `/api` (RouteServiceProvider). Its front end's calls — src/api/stub.ts in mana-project —
// arrive here one by one, the stub leaving as each does. Signing in and its kin first (A, H23), as Laravel
// Breeze's API routes them.
export default function api() {
  // Sets the XSRF-TOKEN cookie, as Sanctum's /sanctum/csrf-cookie: what Ledger asks first when it has none,
  // before anything that changes something (H17).
  Route.get("/csrf-cookie", () => Response.noContent()).name("csrf-cookie");

  // For someone not signed in (409 for someone who is). Each controller names the form request its method
  // takes (H24), which checks what's sent before the method runs.
  Route.middleware("guest").group(() => {
    Route.post("/register", [RegisteredUserController, "store"]).name("register");
    Route.post("/login", [AuthenticatedSessionController, "store"]).name("login");
    Route.post("/forgot-password", [PasswordResetLinkController, "store"])
      .name("password.email")
      .middleware("throttle:6,1,forgot");
    Route.post("/reset-password", [NewPasswordController, "store"]).name("password.store");
  });

  // An invitation by its link's token, for anyone who has it (S9): what it is, and — for the user it's for — joining
  // or turning it down. The token's 64 hex digits, so anything else isn't a route.
  Route.where({ token: "[0-9a-f]{64}" }).group(() => {
    Route.get("/invitations/{token}", [InvitationLinkController, "show"]).name("invitations.show").middleware("throttle:30,1,invitation");
    Route.middleware("auth").group(() => {
      Route.post("/invitations/{token}/accept", [InvitationLinkController, "accept"]).name("invitations.accept");
      Route.post("/invitations/{token}/decline", [InvitationLinkController, "decline"]).name("invitations.decline");
    });
  });

  // A confirmation link, signed or not (S3).
  Route.post("/verify-email/{id}/{hash}", [VerifyEmailController, "store"])
    .name("verification.verify")
    .whereNumber("id")
    .middleware("signed", "throttle:6,1,verify");

  // For someone signed in (401 otherwise).
  Route.middleware("auth").group(() => {
    Route.get("/user", [UserController, "show"]).name("user");

    // Where a page asks to listen to its own private channel (H38): POST /api/broadcasting/auth, answered with what the WebSocket server checks.
    Broadcast.routes({ middleware: ["throttle:60,1,broadcasting"] });

    // Profile (S13): the name and email — a new email waits for its link (S3), which can be sent again or given up
    // — and the password.
    Route.patch("/user", [ProfileController, "update"]).name("user.update").middleware("throttle:10,1,profile");
    Route.post("/user/email/resend", [ProfileController, "resend"]).name("user.email.resend").middleware("throttle:6,1,email-change");
    Route.delete("/user/email/pending", [ProfileController, "cancel"]).name("user.email.cancel");
    Route.put("/user/password", [PasswordController, "update"]).name("user.password").middleware("throttle:6,1,password");

    // Organisations (S12): another of their own, owned and worked in from now on, and which of theirs they work in.
    Route.post("/organisations", [OrganisationController, "store"]).name("organisations.store").middleware("throttle:10,1,organisation");
    Route.put("/user/organisation", [WorkingInController, "update"]).name("user.organisation");

    // The invitations to their own email, to accept or turn down by id (S9, S12): for someone in no organisation, whose
    // page lists them.
    Route.get("/user/invitations", [UserInvitationController, "index"]).name("user.invitations.index");
    Route.post("/user/invitations/{invitation}/accept", [UserInvitationController, "accept"]).name("user.invitations.accept").whereNumber("invitation");
    Route.post("/user/invitations/{invitation}/decline", [UserInvitationController, "decline"]).name("user.invitations.decline").whereNumber("invitation");

    // What the app has told the user (H32), theirs wherever they work: the page, the unread count, one or all marked read, one deleted.
Route.get("/user/notifications", [NotificationController, "index"]).name("user.notifications.index");
Route.post("/user/notifications/read", [NotificationController, "readAll"]).name("user.notifications.read-all");
Route.post("/user/notifications/{notification}/read", [NotificationController, "read"]).name("user.notifications.read").whereUuid("notification");
Route.delete("/user/notifications/{notification}", [NotificationController, "destroy"]).name("user.notifications.destroy").whereUuid("notification");
Route.post("/logout", [AuthenticatedSessionController, "destroy"]).name("logout");
    Route.post("/email/verification-notification", [EmailVerificationNotificationController, "store"])
      .name("verification.send")
      .middleware("throttle:6,1,resend");
  });

  // For a member of the organisation in the path (404 for anyone else), whose role the request has (H26): what
  // acts on an organisation — its members and invitations (S5, S9, S10), then its settings and books — comes here.
  Route.middleware("auth", "organisation").prefix("/organisations/{organisation}").where({ organisation: "[0-9]+" }).group(() => {
    // Its members (S5, S10), each by their user's id.
    Route.get("/members", [MemberController, "index"]).name("organisations.members.index");
    Route.patch("/members/{user}", [MemberController, "update"]).name("organisations.members.update").whereNumber("user");
    Route.delete("/members/{user}", [MemberController, "destroy"]).name("organisations.members.destroy").whereNumber("user");
    Route.post("/members/{user}/ownership", [MemberController, "transfer"]).name("organisations.members.transfer").whereNumber("user");
    // Those asked to join it (S9), each by its id: asked, sent again, taken back.
    Route.get("/invitations", [InvitationController, "index"]).name("organisations.invitations.index");
    Route.post("/invitations", [InvitationController, "store"]).name("organisations.invitations.store");
    Route.post("/invitations/{invitation}/resend", [InvitationController, "resend"]).name("organisations.invitations.resend").whereNumber("invitation").middleware("throttle:6,1,invite");
    Route.delete("/invitations/{invitation}", [InvitationController, "destroy"]).name("organisations.invitations.destroy").whereNumber("invitation");
    // Its chart of accounts (G): read by everyone in it, changed by those who record; the chart's review ticked off.
    Route.get("/accounts", [AccountController, "index"]).name("organisations.accounts.index");
    Route.post("/accounts", [AccountController, "store"]).name("organisations.accounts.store");
    Route.patch("/accounts/{account}", [AccountController, "update"]).name("organisations.accounts.update").whereNumber("account");
    Route.post("/accounts/{account}/archive", [AccountController, "archive"]).name("organisations.accounts.archive").whereNumber("account");
    Route.post("/accounts/{account}/restore", [AccountController, "restore"]).name("organisations.accounts.restore").whereNumber("account");
    Route.delete("/accounts/{account}", [AccountController, "destroy"]).name("organisations.accounts.destroy").whereNumber("account");
    Route.get("/accounts/{account}/entries", [AccountController, "entries"]).name("organisations.accounts.entries").whereNumber("account");
    Route.post("/chart/review", [AccountController, "review"]).name("organisations.chart.review");
    // Its journal (T): read by everyone in it, recorded in by those who record. Its form's starting point comes first, so
    // it isn't taken for an entry.
    Route.get("/entries", [EntryController, "index"]).name("organisations.entries.index");
    Route.get("/entries/setup", [EntryController, "setup"]).name("organisations.entries.setup");
    Route.post("/entries", [EntryController, "store"]).name("organisations.entries.store");
    Route.get("/entries/{entry}", [EntryController, "show"]).name("organisations.entries.show").whereNumber("entry");
    Route.patch("/entries/{entry}", [EntryController, "update"]).name("organisations.entries.update").whereNumber("entry");
    Route.delete("/entries/{entry}", [EntryController, "destroy"]).name("organisations.entries.destroy").whereNumber("entry");
    // Its opening balances (T9): the day the books start and what each balance-sheet account stood at, as one entry.
    Route.get("/opening-balances", [OpeningBalanceController, "show"]).name("organisations.openingBalances.show");
    Route.put("/opening-balances", [OpeningBalanceController, "update"]).name("organisations.openingBalances.update");
    // How it numbers what it records, and the day its books are closed to (S7, S8), for its owner and admins.
    Route.get("/books", [BooksController, "show"]).name("organisations.books.show");
    Route.patch("/books", [BooksController, "update"]).name("organisations.books.update");
    // Its reports (P): worked out from the entries, read by everyone in it.
    Route.get("/reports/profit-and-loss", [ReportController, "profitAndLoss"]).name("organisations.reports.profitAndLoss");
    Route.get("/reports/balance-sheet", [ReportController, "balanceSheet"]).name("organisations.reports.balanceSheet");
    Route.get("/reports/trial-balance", [ReportController, "trialBalance"]).name("organisations.reports.trialBalance");
    Route.get("/reports/general-ledger", [ReportController, "generalLedger"]).name("organisations.reports.generalLedger");
    Route.get("/reports/cash-flow", [ReportController, "cashFlow"]).name("organisations.reports.cashFlow");
    Route.get("/reports/vat-summary", [ReportController, "vatSummary"]).name("organisations.reports.vatSummary");
    Route.get("/reports/ageing", [ReportController, "ageing"]).name("organisations.reports.ageing");
    // A report as a file (P7, P8): csv, xlsx or pdf, with the query the report takes.
    Route.get("/reports/{report}/export", [ReportFileController, "show"]).name("organisations.reports.export");
    // An invoice or credit note as a PDF (I9).
    Route.get("/invoices/{invoice}/pdf", [DocumentFileController, "invoice"]).name("organisations.invoices.pdf").whereNumber("invoice");
    Route.get("/credit-notes/{creditNote}/pdf", [DocumentFileController, "creditNote"]).name("organisations.creditNotes.pdf").whereNumber("creditNote");
    // What its dashboard shows (D), for a period.
    Route.get("/dashboard", [DashboardController, "show"]).name("organisations.dashboard.show");
    // Its invoices to customers and bills from suppliers (I): read by everyone in it, changed by those who record. A draft is
    // issued (an invoice) or entered (a bill) into the books, and voided out of them.
    Route.get("/invoices", [InvoiceController, "index"]).name("organisations.invoices.index");
    Route.post("/invoices", [InvoiceController, "store"]).name("organisations.invoices.store");
    Route.get("/invoices/{invoice}", [InvoiceController, "show"]).name("organisations.invoices.show").whereNumber("invoice");
    Route.patch("/invoices/{invoice}", [InvoiceController, "update"]).name("organisations.invoices.update").whereNumber("invoice");
    Route.delete("/invoices/{invoice}", [InvoiceController, "destroy"]).name("organisations.invoices.destroy").whereNumber("invoice");
    Route.post("/invoices/{invoice}/issue", [InvoiceController, "issue"]).name("organisations.invoices.issue").whereNumber("invoice");
    Route.post("/invoices/{invoice}/void", [InvoiceController, "void"]).name("organisations.invoices.void").whereNumber("invoice");
    Route.post("/invoices/{invoice}/email", [InvoiceController, "email"]).name("organisations.invoices.email").whereNumber("invoice");
    Route.post("/invoices/{invoice}/sent", [InvoiceController, "markSent"]).name("organisations.invoices.markSent").whereNumber("invoice");
    Route.delete("/invoices/{invoice}/sent", [InvoiceController, "markNotSent"]).name("organisations.invoices.markNotSent").whereNumber("invoice");
    Route.get("/bills", [BillController, "index"]).name("organisations.bills.index");
    Route.post("/bills", [BillController, "store"]).name("organisations.bills.store");
    Route.get("/bills/{bill}", [BillController, "show"]).name("organisations.bills.show").whereNumber("bill");
    Route.patch("/bills/{bill}", [BillController, "update"]).name("organisations.bills.update").whereNumber("bill");
    Route.delete("/bills/{bill}", [BillController, "destroy"]).name("organisations.bills.destroy").whereNumber("bill");
    Route.post("/bills/{bill}/enter", [BillController, "enter"]).name("organisations.bills.enter").whereNumber("bill");
    Route.post("/bills/{bill}/void", [BillController, "void"]).name("organisations.bills.void").whereNumber("bill");
    // Payments recorded on them (I7), removed by their entry's id, and the account the latest went to or came from.
    Route.get("/invoices/payment-account", [PaymentController, "invoiceAccount"]).name("organisations.invoices.paymentAccount");
    Route.get("/bills/payment-account", [PaymentController, "billAccount"]).name("organisations.bills.paymentAccount");
    Route.post("/invoices/{invoice}/payments", [PaymentController, "store"]).name("organisations.invoices.payments.store").whereNumber("invoice");
    Route.post("/bills/{bill}/payments", [PaymentController, "store"]).name("organisations.bills.payments.store").whereNumber("bill");
    Route.delete("/payments/{entry}", [PaymentController, "destroy"]).name("organisations.payments.destroy").whereNumber("entry");
    // Credit notes (I1): ours, made from invoices, and suppliers', made from bills; each one's own, and voided.
    Route.get("/credit-notes", [CreditNoteController, "index"]).name("organisations.creditNotes.index");
    Route.get("/supplier-credit-notes", [CreditNoteController, "suppliers"]).name("organisations.supplierCreditNotes.index");
    Route.get("/credit-notes/{creditNote}", [CreditNoteController, "show"]).name("organisations.creditNotes.show").whereNumber("creditNote");
    Route.post("/credit-notes/{creditNote}/email", [CreditNoteController, "email"]).name("organisations.creditNotes.email").whereNumber("creditNote");
    Route.post("/credit-notes/{creditNote}/void", [CreditNoteController, "void"]).name("organisations.creditNotes.void").whereNumber("creditNote");
    Route.post("/invoices/{invoice}/credit-notes", [CreditNoteController, "store"]).name("organisations.invoices.creditNotes.store").whereNumber("invoice");
    Route.post("/bills/{bill}/credit-notes", [CreditNoteController, "store"]).name("organisations.bills.creditNotes.store").whereNumber("bill");
    // Its tax rates (I3): read by everyone in it, changed by its owner and admins.
    Route.get("/tax-rates", [TaxRateController, "index"]).name("organisations.taxRates.index");
    Route.post("/tax-rates", [TaxRateController, "store"]).name("organisations.taxRates.store");
    Route.patch("/tax-rates/{taxRate}", [TaxRateController, "update"]).name("organisations.taxRates.update").whereNumber("taxRate");
    Route.post("/tax-rates/{taxRate}/archive", [TaxRateController, "archive"]).name("organisations.taxRates.archive").whereNumber("taxRate");
    Route.post("/tax-rates/{taxRate}/restore", [TaxRateController, "restore"]).name("organisations.taxRates.restore").whereNumber("taxRate");
    Route.delete("/tax-rates/{taxRate}", [TaxRateController, "destroy"]).name("organisations.taxRates.destroy").whereNumber("taxRate");
    // Its customers and suppliers (K1): read by everyone in it, changed by those who record.
    Route.get("/contacts", [ContactController, "index"]).name("organisations.contacts.index");
    Route.get("/contacts/{contact}", [ContactController, "show"]).name("organisations.contacts.show").whereNumber("contact");
    Route.get("/contacts/{contact}/parties", [ContactController, "parties"]).name("organisations.contacts.parties").whereNumber("contact");
    Route.post("/contacts", [ContactController, "store"]).name("organisations.contacts.store");
    Route.patch("/contacts/{contact}", [ContactController, "update"]).name("organisations.contacts.update").whereNumber("contact");
    Route.post("/contacts/{contact}/archive", [ContactController, "archive"]).name("organisations.contacts.archive").whereNumber("contact");
    Route.post("/contacts/{contact}/restore", [ContactController, "restore"]).name("organisations.contacts.restore").whereNumber("contact");
    Route.delete("/contacts/{contact}", [ContactController, "destroy"]).name("organisations.contacts.destroy").whereNumber("contact");
    // Its settings (S14, I9), for its owner and admins.
    Route.get("/settings", [SettingsController, "show"]).name("organisations.settings.show");
    Route.patch("/settings", [SettingsController, "update"]).name("organisations.settings.update");
    // The signed-in user's own place in it: leaving.
    Route.delete("/membership", [MemberController, "leave"]).name("organisations.membership.destroy");
  });
}
