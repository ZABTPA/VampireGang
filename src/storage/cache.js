const ttl = 3 * 60 * 60 * 1000;
const pending = new WeakMap();

// Share only fetched data. Each caller still checks its own Discord identity.
export async function cached(db, key, load, aliases = () => []) {
  if (!pending.has(db)) pending.set(db, new Map());
  const requests = pending.get(db);
  if (requests.has(key)) return requests.get(key);
  const request = readOrLoad(db, key, load, aliases);
  requests.set(key, request);
  try {
    return await request;
  } finally {
    requests.delete(key);
  }
}

async function readOrLoad(db, key, load, aliases) {
  const entry = await db.get(key);
  if (entry?.expiresAt > Date.now()) return entry;
  const data = await load();
  if (!data) return;
  const expiresAt = Date.now() + ttl;
  const value = { ...data, expiresAt };
  const keys = [...new Set([key, ...aliases(data)])];
  for (const id of keys) await db.put(id, value);
  if (db.setAlarm) {
    await db.put("expires:" + expiresAt + ":" + key, keys);
    if ((await db.getAlarm()) === null) await db.setAlarm(expiresAt);
  }
  return value;
}

// Delete expired snapshots without polling Hypixel or touching account links.
export async function cleanCache(db) {
  const entries = await db.list({ prefix: "expires:", limit: 100 });
  for (const [index, keys] of entries) {
    const expiresAt = Number(index.split(":")[1]);
    if (expiresAt > Date.now()) return db.setAlarm(expiresAt);
    for (const key of keys) {
      if ((await db.get(key))?.expiresAt === expiresAt) await db.delete(key);
    }
    await db.delete(index);
  }
  if (entries.size === 100) await db.setAlarm(Date.now() + 1000);
}
