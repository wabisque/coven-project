import { Factory } from "@hex-js/hex";
import Organisation from "#app/Models/Organisation";

export default class OrganisationFactory extends Factory.for(Organisation) {
  definition() {
    return { name: `Organisation ${this.index}`, currency: "GHS" };
  }
}
