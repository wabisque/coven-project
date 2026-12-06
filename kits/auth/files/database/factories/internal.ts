import { Hash } from "@coven-js/coven";

// Every user it makes signs in with "password", hashed once.
export const password = await Hash.make("password");
