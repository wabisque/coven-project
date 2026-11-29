import assert from "node:assert/strict";
import { test } from "node:test";
import { useDatabase } from "@hex-js/testing";
import Account from "#app/Models/Account";
import Organisation from "#app/Models/Organisation";
import TaxRate from "#app/Models/TaxRate";
import StarterBooks from "#app/Support/StarterBooks";
import { createApp } from "#bootstrap/app";

// Starting the books of organisations made before there were any (the migration that does it calls this): the chart and the rates
// for one with neither, the rates for one with a chart alone, nothing for one with both; and again, nothing. Each test rolled back.
const app = createApp();

useDatabase(app);

const accounts = (organisation: Organisation) => Account.where("organisation_id", organisation.id).count();
const rates = (organisation: Organisation) => TaxRate.where("organisation_id", organisation.id).count();

test("an organisation with no accounts is given the chart and the tax rates", async () => {
  const old = await Organisation.create({ name: "Made before the books", currency: "GHS" });
  const done = await StarterBooks.backfill();

  assert.deepEqual(done, { started: 1, rated: 0 });
  assert.equal(await accounts(old), 27);
  assert.equal(await rates(old), 3);
  assert.equal((await TaxRate.where("organisation_id", old.id).where("is_default", 1).firstOrFail()).name, "VAT 20%");
});

test("…one with a chart and no rates is given the rates alone; one with both is left as it is; and running it again changes nothing", async () => {
  const half = await Organisation.create({ name: "Chart, no rates", currency: "GHS" });
  const whole = await Organisation.create({ name: "Started properly", currency: "GHS" });

  await StarterBooks.start(whole);
  await StarterBooks.start(half);
  await TaxRate.where("organisation_id", half.id).delete();

  const done = await StarterBooks.backfill();

  assert.deepEqual(done, { started: 0, rated: 1 });
  assert.deepEqual([await accounts(half), await rates(half)], [27, 3]);
  assert.deepEqual([await accounts(whole), await rates(whole)], [27, 3]);
  assert.deepEqual(await StarterBooks.backfill(), { started: 0, rated: 0 });
  assert.deepEqual([await accounts(half), await rates(half), await accounts(whole), await rates(whole)], [27, 3, 27, 3]);
});
