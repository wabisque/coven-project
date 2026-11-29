import { Hash } from "@hex-js/hex";

// Every user it makes signs in with "password", hashed once.
export const password = await Hash.make("password");
