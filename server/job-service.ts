import type { Job } from "../shared/types.js";
import { ForgeDatabase } from "./db.js";
import { newId, nowIso } from "./utils.js";

type JobRow = {
  id: string; type: string; status: Job["status"]; progress: number; message: string;
  error: string; created_at: string; updated_at: string;
};

function fromRow(row: JobRow): Job {
  return {
    id: row.id, type: row.type, status: row.status, progress: row.progress,
    message: row.error ? `${row.message}: ${row.error}` : row.message,
    createdAt: row.created_at, updatedAt: row.updated_at,
  };
}

export class JobService {
  constructor(private db: ForgeDatabase) {}

  list(limit = 25) {
    return this.db.all<JobRow>("SELECT * FROM jobs ORDER BY created_at DESC LIMIT ?", [limit]).map(fromRow);
  }

  create(type: string, message: string) {
    const id = newId("job");
    const timestamp = nowIso();
    this.db.run(
      "INSERT INTO jobs (id,type,status,progress,message,error,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?)",
      [id, type, "queued", 0, message, "", timestamp, timestamp],
    );
    return id;
  }

  update(id: string, input: Partial<Pick<JobRow, "status" | "progress" | "message" | "error">>) {
    const current = this.db.get<JobRow>("SELECT * FROM jobs WHERE id=?", [id]);
    if (!current) return;
    this.db.run(
      "UPDATE jobs SET status=?,progress=?,message=?,error=?,updated_at=? WHERE id=?",
      [
        input.status ?? current.status, input.progress ?? current.progress,
        input.message ?? current.message, input.error ?? current.error, nowIso(), id,
      ],
    );
  }

  run<T>(
    type: string,
    message: string,
    task: (progress: (value: number, message: string) => void) => Promise<T>,
  ) {
    const id = this.create(type, message);
    void (async () => {
      this.update(id, { status: "running", progress: 1 });
      try {
        await task((progress, nextMessage) => this.update(id, { progress, message: nextMessage }));
        this.update(id, { status: "success", progress: 100, message: "Complete" });
      } catch (error) {
        this.update(id, {
          status: "failed", progress: 100,
          error: error instanceof Error ? error.message : String(error),
        });
      }
    })();
    return id;
  }
}
