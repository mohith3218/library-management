import cron from "node-cron";
import { cleanCoverAssets } from "../services/book-covers.js";
import { createLoanReminders, processLoanMail } from "./library-deliveries.js";

export function startLibraryJobs(database, sendMail, coverStorage) {
  const options = { timezone: "Asia/Kolkata", noOverlap: true };
  const jobs = [
    ["0 * * * *", () => createLoanReminders(database)],
    ["* * * * *", () => processLoanMail(database, sendMail)],
    ["*/5 * * * *", () => cleanCoverAssets(database.models, coverStorage)],
  ].map(([schedule, run]) => {
    let running;
    const execute = () => {
      running ??= Promise.resolve()
        .then(run)
        .catch(() => {
          console.warn("A library background job will retry on its next run.");
        })
        .finally(() => {
          running = undefined;
        });
      return running;
    };
    const task = cron.schedule(schedule, execute, options);
    void execute();
    return async () => {
      await task.stop();
      await running;
    };
  });
  return () => Promise.all(jobs.map((stop) => stop()));
}
