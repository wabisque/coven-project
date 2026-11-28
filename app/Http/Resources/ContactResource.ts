import { JsonResource } from "@hex-js/hex";
import type Contact from "#app/Models/Contact";

// A customer or supplier (K1), with what they owe the organisation (`owes`) and what it owes them (`owed`), in the
// base currency's minor units, and whether any line names them, so they can only be archived (K3).
export default class ContactResource extends JsonResource<Contact> {
  override async toArray() {
    const contact = this.resource;

    return {
      id: contact.id,
      name: contact.name,
      kind: contact.kind,
      email: contact.email,
      phone: contact.phone,
      address: contact.address,
      tin: contact.tin,
      terms: contact.terms,
      notes: contact.notes,
      archived: contact.archived,
      owes: await contact.owes(),
      owed: await contact.owed(),
      has_lines: await contact.hasLines(),
    };
  }
}
