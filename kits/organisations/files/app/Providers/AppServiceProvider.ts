import {
  Gate,
  ServiceProvider,
  // @coven:coven-imports
} from "@coven-js/coven";
import EnsureOrganisationMember from "#app/Http/Middleware/EnsureOrganisationMember";
import InvitationController from "#app/Http/Controllers/Organisations/InvitationController";
import MemberController from "#app/Http/Controllers/Organisations/MemberController";
import SettingsController from "#app/Http/Controllers/Organisations/SettingsController";
import MembershipPolicy from "#app/Policies/MembershipPolicy";
import OrganisationPolicy from "#app/Policies/OrganisationPolicy";
import CurrentOrganisation from "#app/Support/CurrentOrganisation";
// @coven:imports

// The app's own services, as Laravel's AppServiceProvider: what register() binds (a service, a controller that needs one) and what boot() sets up once everything's registered. The organisation
// a request is for, the middleware that sets it, and the policies the Gate asks. A controller of yours that works within an organisation is made with it: bind it like the ones below.
export default class AppServiceProvider extends ServiceProvider {
  override register() {
    this.app.scoped(CurrentOrganisation, () => new CurrentOrganisation());
    this.app.bind(InvitationController, (scope) => new InvitationController(scope.make(CurrentOrganisation)));
    this.app.bind(MemberController, (scope) => new MemberController(scope.make(CurrentOrganisation)));
    this.app.bind(SettingsController, (scope) => new SettingsController(scope.make(CurrentOrganisation)));
    this.app.bind(EnsureOrganisationMember, (scope) => new EnsureOrganisationMember(scope.make(CurrentOrganisation)));
    // @coven:register
  }

  override boot() {
    Gate.policies(MembershipPolicy, OrganisationPolicy);
    // @coven:boot
  }
}
