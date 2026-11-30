import type { Request } from "@coven-js/coven";
import { Gate, Response, ValidationError } from "@coven-js/coven";
import Exporter from "#app/Exports/Exporter";
import type CurrentOrganisation from "#app/Support/CurrentOrganisation";
import { signedIn } from "#app/Http/internal";

// An example of Files: an organisation's members as a file to keep — `GET /api/organisations/{organisation}/members/export?format=csv|xlsx|pdf`, for its owner and admins, who may see its members.
// Copy it for what else is worth exporting: build a `Sheet`, give it to `Exporter.make()`, send what comes back with `Response.download()`.
export default class MemberExportController {
  private readonly current: CurrentOrganisation;

  constructor(current: CurrentOrganisation) {
    this.current = current;
  }

  async show(request: Request) {
    await Gate.authorise("manageMembers", this.current.organisation);

    const format = request.string("format");

    if(format != "csv" && format != "xlsx" && format != "pdf")
      throw new ValidationError({ format: ["Choose csv, xlsx or pdf."] });

    const organisation = this.current.organisation;
    const user = await signedIn(request);
    const memberships = await organisation.related("memberships").with("user").get();
    const rows = memberships.sortBy((membership) => membership.user?.name ?? "").all().map((membership) => [membership.user?.name ?? "", membership.user?.email ?? "", membership.role] as const);
    const file = await Exporter.make(format, {
      title: `${organisation.name}'s members`,
      subtitle: `${rows.length} ${rows.length == 1 ? "person" : "people"}`,
      filename: "members",
      columns: ["Name", "Email", "Role"],
      rows,
    }, { author: user.name, foot: `Printed by ${user.name}` });

    return Response.download(file, `members.${format}`);
  }
}
