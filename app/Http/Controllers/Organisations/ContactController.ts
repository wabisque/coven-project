import type { Request } from "@hex-js/hex";
import { Gate, HttpError, ValidationError } from "@hex-js/hex";
import ContactRequest from "#app/Http/Requests/Contacts/ContactRequest";
import ContactListResource from "#app/Http/Resources/ContactListResource";
import ContactResource from "#app/Http/Resources/ContactResource";
import Contact from "#app/Models/Contact";
import type CurrentOrganisation from "#app/Support/CurrentOrganisation";
import Settlement from "#app/Support/Settlement";
import Today from "#app/Support/Today";

// An organisation's contacts (K1; the stub's contacts(), createContact(), updateContact() and its kin). Anyone in the
// organisation reads them; those who record — the owner, admins and accountants — change them. Each is found through
// the organisation's own relation, so another organisation's id is a 404. A contact's page, with their receivable and
// payable sides, comes with the reports (P13).
export default class ContactController {
  static readonly requests = { store: ContactRequest, update: ContactRequest };

  private readonly current: CurrentOrganisation;

  constructor(current: CurrentOrganisation) {
    this.current = current;
  }

  // The base currency, and every contact, archived ones too, by name.
  async index() {
    const organisation = await this.current.organisation.load({ contacts: (query) => query.orderBy("name") });

    await Settlement.load(organisation.id, organisation.contacts);

    return new ContactListResource(organisation);
  }

  // A contact's page (K2, P13): the contact, today, and their receivable and payable sides — each shown for the kind they
  // are, or when lines are on it — with how overdue what's owed is, and their lines, newest first.
  async show(request: Request) {
    const organisation = this.current.organisation;
    const contact = await this.target(request);
    const today = Today.date();
    const side = async (name: "Receivables" | "Payables") => {
      const settled = (await Settlement.side(organisation, name, { contactId: contact.id })).get(contact.id);

      return { ageing: Settlement.ageing(settled, today), lines: [...settled?.lines ?? []].reverse() };
    };
    const receivable = await side("Receivables");
    const payable = await side("Payables");

    await Settlement.load(organisation.id, [contact]);

    return {
      currency: organisation.currency,
      today,
      contact: await new ContactResource(contact).toArray(),
      receivable: contact.kind != "supplier" || receivable.lines.length ? receivable : null,
      payable: contact.kind != "customer" || payable.lines.length ? payable : null,
    };
  }

  // Who a printed invoice or credit note is from and to (I9): the organisation's details, which only its owner and admins can
  // change, and the contact's. Anyone in the organisation reads them, since everyone can download an invoice (I12).
  async parties(request: Request) {
    const organisation = this.current.organisation;
    const contact = await this.target(request);

    return {
      currency: organisation.currency,
      from: { name: organisation.name, address: organisation.address ?? "", phone: organisation.phone ?? "", email: organisation.email ?? "", tin: organisation.tin ?? "", vat_number: organisation.vat_number ?? "" },
      to: { name: contact.name, address: contact.address, phone: contact.phone, email: contact.email, tin: contact.tin, vat_number: "" },
    };
  }

  async store(request: ContactRequest) {
    const checked = await this.checked(request, null);
    const contact = await (await Contact.create({ ...checked, organisation_id: this.current.organisation.id })).refresh();

    return new ContactResource(contact).status(201);
  }

  async update(request: ContactRequest) {
    const contact = await this.target(request);

    await contact.update(await this.checked(request, contact));

    return new ContactResource(contact);
  }

  // Hides a contact from pickers and the list; their lines stay, in reports too (K3).
  async archive(request: Request) {
    await Gate.authorise("record", this.current.organisation);

    const contact = await this.target(request);

    await contact.update({ archived: true });

    return new ContactResource(contact);
  }

  async restore(request: Request) {
    await Gate.authorise("record", this.current.organisation);

    const contact = await this.target(request);

    await contact.update({ archived: false });

    return new ContactResource(contact);
  }

  // Removes a contact for good: only one no line names (K3).
  async destroy(request: Request) {
    await Gate.authorise("record", this.current.organisation);

    const contact = await this.target(request);

    if(await contact.hasLines())
      throw new HttpError(422, "Lines name this contact, so they can only be archived.");

    await contact.delete();

    return null;
  }

  private target(request: Request) {
    return this.current.organisation.related("contacts").where("id", Number(request.route("contact"))).firstOrFail();
  }

  // What the form sent, refused as the stub refused it (K1): a name of its own, and a kind their lines allow — a
  // customer with lines on Payables can't become only a customer, a supplier with lines on Receivables only a supplier.
  private async checked(request: ContactRequest, existing: Contact | null) {
    const input = request.validated();
    const clash = await this.current.organisation.related("contacts").where("id", "!=", existing?.id ?? 0).where("name", input.name).first();

    if(clash)
      throw new ValidationError({ name: [`There's already a contact called ${clash.name}.`] });

    if(existing) {
      const sides = await existing.sides();

      if(input.kind == "supplier" && sides.has("Receivables"))
        throw new ValidationError({ kind: ["They have lines on Receivables, so they stay a customer (or both)."] });

      if(input.kind == "customer" && sides.has("Payables"))
        throw new ValidationError({ kind: ["They have lines on Payables, so they stay a supplier (or both)."] });
    }

    return {
      name: input.name,
      kind: input.kind as Contact["kind"],
      email: input.email ?? "",
      phone: input.phone ?? "",
      address: input.address ?? "",
      tin: input.tin ?? "",
      terms: input.terms,
      notes: input.notes ?? "",
    };
  }
}
