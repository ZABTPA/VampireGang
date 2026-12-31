import { DurableObject } from "cloudflare:workers";
import { Notice } from "../services/http.js";
import { execute } from "../commands/index.js";
import { cleanCache } from "./cache.js";

export class VampServer extends DurableObject {
  busy = new Set();
  async alarm() {
    await cleanCache(this.ctx.storage);
  }
  async run(job) {
    const key = job.user.id;
    if (this.busy.has(key))
      return { kind: "error", message: "Your previous command is still running." };
    this.busy.add(key);
    try {
      return await execute(job, this.env, this.ctx.storage);
    } catch (e) {
      if (e instanceof Notice)
        return {
          kind: "error",
          reason: e.reason,
          message: e.message,
          retry: job.action === "verify",
        };
      console.error("Unexpected error", job.action, e.name);
      return { kind: "error", message: "Something went wrong. Try again later." };
    } finally {
      this.busy.delete(key);
    }
  }
}
