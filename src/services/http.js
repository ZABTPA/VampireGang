export class Notice extends Error {
  constructor(message, reason) {
    super(message);
    this.reason = reason;
  }
}

export async function api(service, url, options = {}) {
  let res;
  try {
    res = await fetch(url, { ...options, signal: AbortSignal.timeout(6000) });
    if (res.ok) return res.status === 204 ? null : await res.json();
  } catch {
    throw new Notice(service + " is unavailable. Try again later.");
  }
  if (res.status === 429)
    throw new Notice(service + " is rate limiting requests. Try again in a minute.");
  if (service === "Discord" && res.status === 403)
    throw new Notice(
      "Access denied. Ask an admin to check the bot’s permissions and role position.",
    );
  throw new Notice(service + " returned error " + res.status + ". Please contact a server admin.");
}
