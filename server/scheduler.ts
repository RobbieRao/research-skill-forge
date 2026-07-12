import type { RuntimeConfig } from "./config.js";
import { ForgeDatabase } from "./db.js";
import { JobService } from "./job-service.js";
import { SourceService } from "./source-service.js";

export function startScheduler(
  config: RuntimeConfig,
  db: ForgeDatabase,
  jobs: JobService,
  sources: SourceService,
) {
  let lastRun = db.get<{ value_json: string }>("SELECT value_json FROM settings WHERE key='lastScheduledSync'")?.value_json || "";
  const tick = () => {
    if (!config.autoSync) return;
    const now = new Date();
    const date = now.toISOString().slice(0, 10);
    if (now.getHours() !== config.scheduleHour || lastRun === date) return;
    lastRun = date;
    db.run(
      "INSERT INTO settings (key,value_json) VALUES ('lastScheduledSync',?) ON CONFLICT(key) DO UPDATE SET value_json=excluded.value_json",
      [date],
    );
    jobs.run("scheduled-sync", "Daily upstream update", async (progress) => {
      await sources.syncAll(true, (done, total, name) => progress(Math.round((done / Math.max(total, 1)) * 100), `Syncing ${name}`));
    });
  };
  const timer = setInterval(tick, 60 * 60 * 1000);
  tick();
  return () => clearInterval(timer);
}
