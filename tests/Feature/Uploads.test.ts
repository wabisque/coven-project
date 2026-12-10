import assert from "node:assert/strict";
import { after, test } from "node:test";
import { config, Route, Storage, UploadedFile } from "@coven-js/coven";
import { createTestClient } from "@coven-js/testing";
import { createApp } from "#bootstrap/app";

// File uploads: a form with files is read, judged by its bytes, and kept on the private disk under a name the app makes — never the client's. (The routes here are the test's own: the starter
// has no upload of its own; yours validates and stores in its action, as `Route.post("/_avatar")` does.)
const app = createApp();

Route.post("/_avatar", async (request) => {
  const { avatar } = await request.validate({ avatar: "required|image|max:100|dimensions:min_width=32" });

  return { path: await avatar.store("avatars"), type: avatar.type, name: avatar.name };
});

const client = await createTestClient(app);

after(() => client.close());

test("a picture is stored on the private disk under a name the app made", async () => {
  const disk = Storage.fake();
  const sent = await client.postMultipart("/_avatar", { avatar: UploadedFile.fakeImage("../../my face.png", 64, 64) }, { headers: { accept: "application/json" } });

  sent.assertOk().assertJsonPath("type", "image/png").assertJsonPath("name", "my face.png");

  const path = String(sent.json("path"));

  assert.match(path, /^avatars\/[0-9a-f]{40}\.png$/);
  await disk.assertExists(path);
});

test("what isn't what it says is refused, by its bytes", async () => {
  const disk = Storage.fake();
  const script = await client.postMultipart("/_avatar", { avatar: UploadedFile.fake("me.png", "<?php echo 1;", { type: "image/png" }) }, { headers: { accept: "application/json" } });
  const small = await client.postMultipart("/_avatar", { avatar: UploadedFile.fakeImage("tiny.png", 8, 8) }, { headers: { accept: "application/json" } });

  script.assertUnprocessable().assertJsonValidationErrors(["avatar"]);
  small.assertUnprocessable().assertJsonValidationErrors(["avatar"]);
  assert.deepEqual(await disk.allFiles(), []);
});

test("an S3 disk is there to choose, from the environment, and says what's missing when it's asked for", () => {
  assert.equal(config("filesystems.disks.s3.driver"), "s3");
  assert.equal(config("filesystems.disks.s3.region"), "us-east-1");
  // No bucket or keys in .env.testing: the disk isn't made until it's asked for, and then says which setting to give it.
  assert.throws(() => Storage.disk("s3"), (error: Error) => error.message.includes("disks.s3.bucket"));
});

test("the default disk is private, in storage/app, and uploads are held to what the settings say", () => {
  assert.equal(config("filesystems.default"), "local");
  assert.equal(config("filesystems.disks.local.root"), "storage/app");
  assert.equal(config("http.uploads.maxFiles"), 20);
  assert.match(config("http.uploads.tempPath"), /storage\/framework\/tmp$/);
});
