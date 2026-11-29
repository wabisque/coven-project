import { config, Mailable } from "@hex-js/hex";

// An invoice or a credit note sent to the customer it's for (I9, H44, H46): a few lines saying who it's from, what it comes to and when it's due, an optional
// message of the sender's own, and the invoice itself as a PDF attached. It's from the organisation (the app's address, the organisation's
// name beside it) and replies go to the organisation's own address, or the sender's if it hasn't one.
export default class InvoiceMail extends Mailable {
  readonly details: { kind?: "invoice" | "credit note"; organisation: string; customer: string; number: string; due: string; amount: string; message: string; replyTo: string; file: Uint8Array; fileName: string };

  constructor(details: InvoiceMail["details"]) {
    super();
    this.details = details;
  }

  build() {
    const { kind = "invoice", organisation, customer, number, due, amount, message, replyTo, file, fileName } = this.details;
    const noun = kind == "invoice" ? "Invoice" : "Credit note";

    this.from({ address: String(config("mail.from.address")), name: organisation })
      .replyTo(replyTo)
      .subject(`${noun} ${number} from ${organisation}`)
      .greeting(`Hello ${customer},`)
      .line(kind == "invoice" ? `${organisation} has sent you invoice ${number}: ${amount}, due ${due}.` : `${organisation} has sent you credit note ${number}: ${amount}, credited against ${due}.`);

    if(message)
      this.line(message);

    this.line(`The ${kind} is attached as a PDF.`)
      .salutation(`Regards,\n${organisation}`)
      .attachData(file, fileName, { mime: "application/pdf" });
  }
}
