import { env } from "@coven-js/coven";

// Mail, as Laravel's config/mail.php: written out to the console while developing (the `log` mailer), so a
// reset link can be read and followed; kept for the tests to read (`array`); sent to a mail server for real (`smtp`),
// by setting MAIL_MAILER=smtp and the MAIL_* settings of the service sending it (its host, port, username and password).
// Unless MAIL_ENCRYPTION says otherwise, port 465 is `tls`, 587 `starttls`, and any other `starttls` if there's a
// MAIL_USERNAME (Mailtrap's 2525) or none if there isn't (a mail catcher's 1025).
export default {
  default: env("MAIL_MAILER", "log"),
  mailers: {
    log: { transport: "log" },
    array: { transport: "array" },
    smtp: {
      transport: "smtp",
      host: env("MAIL_HOST", "127.0.0.1"),
      port: env("MAIL_PORT", 587),
      encryption: env("MAIL_ENCRYPTION", null),
      username: env("MAIL_USERNAME", null),
      password: env("MAIL_PASSWORD", null),
      timeout: env("MAIL_TIMEOUT", 30),
      verifyPeer: env("MAIL_VERIFY_PEER", true),
    },
  },
  from: {
    address: env("MAIL_FROM_ADDRESS", "hello@example.com"),
    name: env("MAIL_FROM_NAME", "Coven Starter"),
  },
};
