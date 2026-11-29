import type { Request } from "@hex-js/hex";
import { AuthenticationError, Event, Gate } from "@hex-js/hex";
import MemberRemoved from "#app/Events/MemberRemoved";
import ChangeRoleRequest from "#app/Http/Requests/Members/ChangeRoleRequest";
import MemberResource from "#app/Http/Resources/MemberResource";
import UserResource from "#app/Http/Resources/UserResource";
import type Membership from "#app/Models/Membership";
import type CurrentOrganisation from "#app/Support/CurrentOrganisation";

// An organisation's members (S5, S10; the stub's members(), changeRole(), removeMember(), transferOwnership()):
// who's in it and in what role, a role changed, someone taken out, the owner handing it to an admin. Under
// `/organisations/{organisation}` (H26), so the organisation is the request's, and a member of another's is
// not found. Each is a policy's to allow (H25), in its words.
export default class MemberController {
  static readonly requests = { update: ChangeRoleRequest };

  private readonly current: CurrentOrganisation;

  constructor(current: CurrentOrganisation) {
    this.current = current;
  }

  // Everyone in it, by name — for its owner and admins (the invitations waiting are `/invitations`).
  async index() {
    await Gate.authorise("manageMembers", this.current.organisation);

    const memberships = await this.current.organisation.related("memberships").with("user").get();

    return MemberResource.collection(memberships.sortBy((membership) => membership.user?.name ?? ""));
  }

  async update(request: ChangeRoleRequest) {
    const membership = await this.target(request);

    await Gate.authorise("update", membership);
    await membership.update({ role: request.validated("role") as Membership["role"] });

    return new MemberResource(await membership.load("user"));
  }

  async destroy(request: Request) {
    const user = await signedIn(request);
    const membership = await this.target(request);

    await Gate.authorise("delete", membership);
    await membership.end();
    await Event.dispatch(new MemberRemoved(membership.organisation_id, membership.user_id, user.id));

    return null;
  }

  // The owner makes an admin the owner, and is an admin: the user as the API has them, their role changed.
  async transfer(request: Request) {
    const user = await signedIn(request);
    const membership = await this.target(request);

    await Gate.authorise("transfer", membership);
    await membership.receiveOwnership(this.current.membership);

    return new UserResource(await (await user.refresh()).withOrganisations());
  }

  // Leaving it, by the signed-in user: the user as the API has them, working in another organisation if it was
  // this one (S10, S12).
  async leave(request: Request) {
    const user = await signedIn(request);

    await Gate.authorise("leave", this.current.membership);
    await this.current.membership.end();

    return new UserResource(await (await user.refresh()).withOrganisations());
  }

  // The member the route's `{user}` names, in this organisation: not found if it's another's.
  private target(request: Request) {
    return this.current.organisation
      .related("memberships")
      .where("user_id", Number(request.route("user")))
      .firstOrFail();
  }
}

async function signedIn(request: Request) {
  const user = await request.user();

  if(!user)
    throw new AuthenticationError();

  return user;
}
