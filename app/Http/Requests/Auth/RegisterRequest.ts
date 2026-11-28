import { FormRequest } from "@hex-js/hex";
import Currencies from "#app/Support/Currencies";

// Registering (A1, A6, A7; the stub's register()): a name, an email, an organisation and its base currency
// (D5), a password of 8 characters or more, confirmed, and the terms agreed to. With an invitation's token
// (S9), the organisation and its currency are the invitation's, so they aren't asked for.
export default class RegisterRequest extends FormRequest.rules({
  name: "required|string|max:255",
  email: "required|string|email|max:255",
  organisation: "required_without:invitation|string|max:255",
  currency: `required_without:invitation|string|${Currencies.rule}` as const,
  password: "required|string|min:8|confirmed",
  terms: "accepted",
  invitation: "nullable|string",
}) {}
