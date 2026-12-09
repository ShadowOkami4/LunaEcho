import pino from "pino";
import { afterEach, describe, expect, it, vi } from "vitest";

import { PeriodicJob } from "../../src/infrastructure/tasks/periodic-job.js";

const logger = pino({ level: "silent" });

describe("PeriodicJob", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("skips a run while the previous one is still busy", async () => {
    let release: () => void = () => undefined;
    const run = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          release = resolve;
        }),
    );
    const job = new PeriodicJob({ intervalMilliseconds: 1_000, name: "slow", run }, logger);

    const first = job.runOnce();
    await job.runOnce();
    expect(run).toHaveBeenCalledTimes(1);

    release();
    await first;
    void job.runOnce();
    expect(run).toHaveBeenCalledTimes(2);
  });

  it("logs a failing run and keeps running later ones", async () => {
    const error = vi.spyOn(logger, "error");
    const run = vi.fn().mockRejectedValueOnce(new Error("boom")).mockResolvedValue(undefined);
    const job = new PeriodicJob({ intervalMilliseconds: 1_000, name: "flaky", run }, logger);

    await job.runOnce();
    await job.runOnce();

    expect(run).toHaveBeenCalledTimes(2);
    expect(error).toHaveBeenCalledOnce();
  });

  it("runs on its interval, optionally at start, and stops when closed", async () => {
    vi.useFakeTimers();
    const run = vi.fn(() => Promise.resolve());
    const job = new PeriodicJob(
      { intervalMilliseconds: 1_000, name: "tick", run, runOnStart: true },
      logger,
    );

    job.start();
    job.start();
    expect(run).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(2_000);
    expect(run).toHaveBeenCalledTimes(3);

    await job.close();
    await vi.advanceTimersByTimeAsync(5_000);
    expect(run).toHaveBeenCalledTimes(3);
  });
});
