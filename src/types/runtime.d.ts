/**
 * Modern Scheduler API for event loop yielding.
 */
interface Scheduler {
  yield(): Promise<void>;
}

declare global {
  /**
   * The global scheduler instance for prioritizing tasks.
   */
  var scheduler: Scheduler | undefined;
}

export { };

