import { JsonResource } from "@coven-js/coven";
import type Organisation from "#app/Models/Organisation";

// An organisation's settings, as a settings page shows them: its name.
export default class OrganisationSettingsResource extends JsonResource<Organisation> {
  override toArray() {
    return { name: this.resource.name };
  }
}
