import { FormRequest } from "@coven-js/coven";

// Registering: a name, an email, an organisation of their own and a password of 8 characters or more, confirmed (`password_confirmation`). With an invitation's token, the organisation is the
// invitation's, so it isn't asked for.
export default class RegisterRequest extends FormRequest.rules({
  name: "required|string|max:255",
  email: "required|string|email|max:255",
  organisation: "required_without:invitation|string|max:255",
  password: "required|string|min:8|confirmed",
  invitation: "nullable|string",
}) {}
