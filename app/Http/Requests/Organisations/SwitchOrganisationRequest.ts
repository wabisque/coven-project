import { FormRequest } from "@hex-js/hex";

// Working in another of the user's organisations (S12; the stub's switchOrganization()): which, by its id.
export default class SwitchOrganisationRequest extends FormRequest.rules({
  organisation: "required|integer",
}) {}
