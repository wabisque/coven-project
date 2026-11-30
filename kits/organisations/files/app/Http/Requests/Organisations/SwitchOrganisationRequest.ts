import { FormRequest } from "@coven-js/coven";

// Working in another of the user's organisations: which, by its id.
export default class SwitchOrganisationRequest extends FormRequest.rules({
  organisation: "required|integer",
}) {}
