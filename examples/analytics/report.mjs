import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import { renderDashboard } from "./dashboard.mjs";

const base = new URL("./", import.meta.url);
const migrations = new URL("../../drizzle/", base);
const reportNames = ["events", "storage", "moderation", "cohorts", "quality", "daily"];
export const SAMPLE_AS_OF = Date.parse("2026-02-14T12:00:00Z");

export function openSample({ anomalies = false } = {}) {
  const db = new DatabaseSync(":memory:");
  try {
    for (const file of readdirSync(migrations).filter((name) => name.endsWith(".sql")).sort()) {
      db.exec(readFileSync(new URL(file, migrations), "utf8"));
    }
    db.exec(readFileSync(new URL("fixture.sql", base), "utf8"));
    if (anomalies) db.exec(readFileSync(new URL("anomalies.sql", base), "utf8"));
    db.exec("PRAGMA query_only = ON");
    return db;
  } catch (error) {
    db.close();
    throw error;
  }
}

export function readReport(db, name, asOf = SAMPLE_AS_OF) {
  if (!reportNames.includes(name)) throw new Error(`Unknown report: ${name}`);
  const query = db.prepare(readFileSync(new URL(`${name}.sql`, base), "utf8"));
  return name === "moderation" ? query.all({ as_of: asOf }) : query.all();
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  const [name, ...flags] = process.argv.slice(2);
  const anomalies = name === "quality" && flags.length === 1 && flags[0] === "--anomalies";
  if (![...reportNames, "dashboard"].includes(name) || (flags.length && !anomalies)) {
    process.stderr.write(`Usage: node examples/analytics/report.mjs <${reportNames.join("|")}|dashboard> [--anomalies for quality]\n`);
    process.exitCode = 1;
  } else {
    const db = openSample({ anomalies });
    try {
      const output = name === "dashboard"
        ? renderDashboard({
            events: readReport(db, "events"),
            storage: readReport(db, "storage"),
            moderation: readReport(db, "moderation"),
            asOf: SAMPLE_AS_OF,
          })
        : JSON.stringify(readReport(db, name), null, 2);
      process.stdout.write(output + "\n");
    } finally {
      db.close();
    }
  }
}
