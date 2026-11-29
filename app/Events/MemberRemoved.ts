// An admin or the owner has removed a member from an organisation (S10); a member who left of their own accord isn't this. Ids, plain
// values, as a queued listener is given them as JSON (H31). `by` is who removed them.
export default class MemberRemoved {
  readonly organisation: number;
  readonly user: number;
  readonly by: number;

  constructor(organisation: number, user: number, by: number) {
    this.organisation = organisation;
    this.user = user;
    this.by = by;
  }
}
