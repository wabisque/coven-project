import { Hash, Seeder } from "@hex-js/hex";
import Organisation from "#app/Models/Organisation";
import User from "#app/Models/User";
import StarterBooks from "#app/Support/StarterBooks";
import SampleBooks from "#database/samples/SampleBooks";

// The world Ledger's stub shows (`src/api/stub.ts`), for development: Ama Mensah owns Mensah & Sons Trading,
// with Kofi, Esi and Yaw; she keeps the accounts of Adjoa's Bakery; Kwame owns Osei Pharmacy. Everyone signs in
// with "password".
export default class DatabaseSeeder extends Seeder {
  async run() {
    const password = await Hash.make("password");
    const person = (name: string, email: string) => User.create({
      name,
      email,
      email_verified_at: new Date(),
      password,
      terms_accepted_at: new Date(),
    });

    const ama = await person("Ama Mensah", "ama@mensah.test");
    const kofi = await person("Kofi Boateng", "kofi@mensah.test");
    const esi = await person("Esi Owusu", "esi.owusu@mail.test");
    const yaw = await person("Yaw Asante", "yaw@mensah.test");
    const adjoa = await person("Adjoa Owusu", "adjoa@bakery.test");
    const kwame = await person("Kwame Osei", "kwame@oseipharmacy.test");

    const mensah = await Organisation.create({
      name: "Mensah & Sons Trading",
      currency: "GHS",
      address: "14 Liberation Road, Accra\nGA-123-4567",
      phone: "030 200 0000",
      email: "accounts@mensah.test",
      tin: "C0001234567",
      vat_number: "V0012345678",
    });
    const bakery = await Organisation.create({ name: "Adjoa's Bakery", currency: "GHS" });
    const pharmacy = await Organisation.create({ name: "Osei Pharmacy", currency: "GHS" });

    await mensah.related("members").attach(ama, { role: "owner" });
    await mensah.related("members").attach(kofi, { role: "admin" });
    await mensah.related("members").attach(esi, { role: "accountant" });
    await mensah.related("members").attach(yaw, { role: "viewer" });
    await bakery.related("members").attach(adjoa, { role: "owner" });
    await bakery.related("members").attach(ama, { role: "accountant" });
    await pharmacy.related("members").attach(kwame, { role: "owner" });

    // Mensah & Sons starts established, with the sample books' extras; the others from the template, to be reviewed.
    await StarterBooks.start(mensah, { sample: true });
    await StarterBooks.start(bakery);
    await StarterBooks.start(pharmacy);
    // …and its year: the opening balances, a year of entries, invoices and bills, as Ama and Kofi recorded them.
    await SampleBooks.book(mensah, { "Ama Mensah": ama, "Kofi Boateng": kofi });
    const working: [User, Organisation][] = [[ama, mensah], [kofi, mensah], [esi, mensah], [yaw, mensah], [adjoa, bakery], [kwame, pharmacy]];

    for(const [user, organisation] of working)
      await user.update({ current_organisation_id: organisation.id });
  }
}
