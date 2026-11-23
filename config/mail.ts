import { env } from "@hex-js/hex";

// Mail (H21), as Laravel's config/mail.php: written out to the console while developing (the `log` mailer), so a
// reset link can be read and followed; kept for the tests to read (`array`). Sending it for real comes before
// Ledger goes live.
export default {
  default: env("MAIL_MAILER", "log"),
  mailers: {
    log: { transport: "log" },
    array: { transport: "array" },
  },
  from: {
    address: env("MAIL_FROM_ADDRESS", "hello@ledger.test"),
    name: env("MAIL_FROM_NAME", "Ledger"),
  },
};
