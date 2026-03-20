/**
 * @abstract
 */
export default class Controller {
  constructor() {
    if (new.target == Controller)
      throw new Error('Cannot instantiate abstract class Controller.');
  }
}
