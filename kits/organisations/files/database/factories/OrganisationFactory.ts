import { Factory } from "@coven-js/coven";
import Organisation from "#app/Models/Organisation";

// An organisation, for tests and seeders: `await OrganisationFactory.new().create({ name: "Acme" })`.
export default class OrganisationFactory extends Factory.for(Organisation) {
  definition() {
    return { name: `Organisation ${this.index}` };
  }
}
