import {
  Response,
  Route,
  // @coven:coven-imports
} from "@coven-js/coven";
// @coven:imports

// The API, under `/api` (RouteServiceProvider), as Laravel's routes/api.php: `npm run coven route:list` lists them all.
export default function api() {
  // Sets the XSRF-TOKEN cookie, as Sanctum's /sanctum/csrf-cookie: what a front end asks first when it has none, before anything that changes something.
  Route.get("/csrf-cookie", () => Response.noContent()).name("csrf-cookie");

  // @coven:routes
}
