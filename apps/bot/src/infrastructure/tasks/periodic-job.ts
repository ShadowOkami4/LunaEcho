import { toError, type AppLogger } from "@lunaecho/core";

import type { CloseableResource } from "../../app/luna-application.js";

/** Work a module repeats on a fixed interval while the bot runs, such as polling due reminders. */
export type PeriodicJobDefinition = Readonly<{
  intervalMilliseconds: number;
  /** Shown in logs when a run fails. */
  name: string;
  run: () => Promise<unknown>;
  /** Also runs once as soon as the bot is ready instead of waiting one interval. */
  runOnStart?: boolean;
}>;

/**
 * Runs a {@link PeriodicJobDefinition} until closed. A run that is still busy when the next one
 * is due is skipped, so slow work never piles up, and a failing run is logged without stopping
 * later ones.
 */
export class PeriodicJob implements CloseableResource {
  private busy = false;
  private timer: ReturnType<typeof setInterval> | undefined;

  public constructor(
    private readonly definition: PeriodicJobDefinition,
    private readonly logger: AppLogger,
  ) {}

  public get name(): string {
    return this.definition.name;
  }

  /** Starting twice keeps the first timer. */
  public start(): void {
    if (this.timer !== undefined) {
      return;
    }

    this.timer = setInterval(() => {
      void this.runOnce();
    }, this.definition.intervalMilliseconds);
    this.timer.unref();

    if (this.definition.runOnStart === true) {
      void this.runOnce();
    }
  }

  public close(): Promise<void> {
    if (this.timer !== undefined) {
      clearInterval(this.timer);
      this.timer = undefined;
    }

    return Promise.resolve();
  }

  /** Runs the job now unless a run is already in progress; never throws. */
  public async runOnce(): Promise<void> {
    if (this.busy) {
      return;
    }

    this.busy = true;

    try {
      await this.definition.run();
    } catch (error) {
      this.logger.error({ err: toError(error), job: this.definition.name }, "Periodic job failed");
    } finally {
      this.busy = false;
    }
  }
}
