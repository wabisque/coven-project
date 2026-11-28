import { JsonResource } from "@hex-js/hex";
import ContactResource from "#app/Http/Resources/ContactResource";
import type Contact from "#app/Models/Contact";
import type Organisation from "#app/Models/Organisation";

// An organisation's contacts (K1), as Contacts lists them: its base currency, which what they owe and are owed is in,
// and every contact — archived ones too, which the page hides — by name.
export default class ContactListResource extends JsonResource<Organisation & { readonly contacts: readonly Contact[] }> {
  override toArray() {
    return {
      currency: this.resource.currency,
      contacts: ContactResource.collection(this.resource.contacts),
    };
  }
}
