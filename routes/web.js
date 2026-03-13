import { RouteFacade as Route } from "@ighx/hex";

import TestController from "#app/controllers/TestController.js";

export default function routes() {
  Route.get("/greetings/{name}", [TestController, "greet"]);
  Route.get("/view", [TestController, "view"]);
}
