import { config, Gate, ServiceProvider, Threads } from "@hex-js/hex";
import EnsureOrganisationMember from "#app/Http/Middleware/EnsureOrganisationMember";
import AccountController from "#app/Http/Controllers/Organisations/AccountController";
import BooksController from "#app/Http/Controllers/Organisations/BooksController";
import OpeningBalanceController from "#app/Http/Controllers/Organisations/OpeningBalanceController";
import EntryController from "#app/Http/Controllers/Organisations/EntryController";
import ContactController from "#app/Http/Controllers/Organisations/ContactController";
import BillController from "#app/Http/Controllers/Organisations/BillController";
import CreditNoteController from "#app/Http/Controllers/Organisations/CreditNoteController";
import DashboardController from "#app/Http/Controllers/Organisations/DashboardController";
import DocumentFileController from "#app/Http/Controllers/Organisations/DocumentFileController";
import InvoiceController from "#app/Http/Controllers/Organisations/InvoiceController";
import PaymentController from "#app/Http/Controllers/Organisations/PaymentController";
import ReportController from "#app/Http/Controllers/Organisations/ReportController";
import ReportFileController from "#app/Http/Controllers/Organisations/ReportFileController";
import TaxRateController from "#app/Http/Controllers/Organisations/TaxRateController";
import InvitationController from "#app/Http/Controllers/Organisations/InvitationController";
import MemberController from "#app/Http/Controllers/Organisations/MemberController";
import SettingsController from "#app/Http/Controllers/Organisations/SettingsController";
import MembershipPolicy from "#app/Policies/MembershipPolicy";
import OrganisationPolicy from "#app/Policies/OrganisationPolicy";
import CurrentOrganisation from "#app/Support/CurrentOrganisation";

// The app's own services, as Laravel's AppServiceProvider: what register() binds, the factories making them
// once boot() has loaded the configuration. The organisation a request is for (H26), the middleware that sets
// it, and the policies the Gate asks (H25).
export default class AppServiceProvider extends ServiceProvider {
  override register() {
    this.app.scoped(CurrentOrganisation, () => new CurrentOrganisation());
    this.app.bind(AccountController, (scope) => new AccountController(scope.make(CurrentOrganisation)));
    this.app.bind(BooksController, (scope) => new BooksController(scope.make(CurrentOrganisation)));
    this.app.bind(OpeningBalanceController, (scope) => new OpeningBalanceController(scope.make(CurrentOrganisation)));
    this.app.bind(EntryController, (scope) => new EntryController(scope.make(CurrentOrganisation)));
    this.app.bind(ContactController, (scope) => new ContactController(scope.make(CurrentOrganisation)));
    this.app.bind(BillController, (scope) => new BillController(scope.make(CurrentOrganisation)));
    this.app.bind(InvoiceController, (scope) => new InvoiceController(scope.make(CurrentOrganisation)));
    this.app.bind(CreditNoteController, (scope) => new CreditNoteController(scope.make(CurrentOrganisation)));
    this.app.bind(PaymentController, (scope) => new PaymentController(scope.make(CurrentOrganisation)));
    this.app.bind(DashboardController, (scope) => new DashboardController(scope.make(CurrentOrganisation)));
    this.app.bind(ReportController, (scope) => new ReportController(scope.make(CurrentOrganisation)));
    this.app.bind(ReportFileController, (scope) => new ReportFileController(scope.make(CurrentOrganisation)));
    this.app.bind(DocumentFileController, (scope) => new DocumentFileController(scope.make(CurrentOrganisation)));
    this.app.bind(TaxRateController, (scope) => new TaxRateController(scope.make(CurrentOrganisation)));
    this.app.bind(InvitationController, (scope) => new InvitationController(scope.make(CurrentOrganisation)));
    this.app.bind(MemberController, (scope) => new MemberController(scope.make(CurrentOrganisation)));
    this.app.bind(SettingsController, (scope) => new SettingsController(scope.make(CurrentOrganisation)));
    this.app.bind(EnsureOrganisationMember, (scope) => new EnsureOrganisationMember(scope.make(CurrentOrganisation)));
  }

  override boot() {
    Gate.policies(MembershipPolicy, OrganisationPolicy);
    // How many files are laid out at once (H45), by what the server can hold.
    Threads.limit(config("exports.workers"));
  }
}
