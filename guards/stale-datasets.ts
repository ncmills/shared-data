// guards/stale-datasets.ts — class: ANY stale dataset (judges, offices, rosters, prices...).
// Every row of every configured dataset must carry a researched-on / as-of date no older
// than that dataset's maxAgeDays. Missing or unparseable date = FAIL.
// Today's fault (2026-11-27): idonthaveawill had 47 rows researched 2026-03-24.
import { type Guard, type DataSource, type Finding, fail, msgF, pass, loadRows, getPath, label, cap } from "./lib.ts";

export interface Dataset extends DataSource { dateField?: string; maxAgeDays: number; idField?: string }
export interface StaleDatasetsConfig { datasets?: Dataset[] }
const DAY = 86_400_000;

export const staleDatasets: Guard = async (cfg: StaleDatasetsConfig, ctx) => {
  if (!cfg.datasets?.length) return fail(["config names no datasets: nothing would be checked"]);
  const reasons: string[] = []; // display: one aggregate line per dataset
  const findings: Finding[] = []; // baseline keys: one per row (file#export|rowId|kind)
  const push = (m: string) => { reasons.push(m); findings.push(msgF(m)); };
  let total = 0;
  for (const ds of cfg.datasets) {
    const field = "researched_on"; // ONE date field name fleet-wide (what the real data uses)
    if (ds.dateField !== undefined && ds.dateField !== field) { push(`${label(ds)}: dateField "${ds.dateField}" -- the fleet uses one date field, researched_on`); continue; }
    if (!(ds.maxAgeDays > 0)) { push(`${label(ds)}: maxAgeDays missing or not positive`); continue; }
    let rows: unknown[];
    try { rows = await loadRows(ctx.repoRoot, ds); } catch (e) { push(`could not load ${label(ds)}: ${(e as Error).message}`); continue; }
    if (!rows.length) { push(`${label(ds)}: 0 rows (an empty dataset is not a fresh one)`); continue; }
    const missing: string[] = [];
    const old = new Map<string, number>(); // date -> count
    rows.forEach((r, i) => {
      total++;
      const id = String(getPath(r, ds.idField ?? "id") ?? `#${i}`);
      const raw = getPath(r, field);
      const t = typeof raw === "string" || typeof raw === "number" ? Date.parse(String(raw)) : NaN;
      if (Number.isNaN(t)) { missing.push(id); findings.push({ key: `${label(ds)}|${id}|no-date`, msg: `${label(ds)}: row ${id} has no valid ${field}` }); return; }
      if ((ctx.now.getTime() - t) / DAY > ds.maxAgeDays) {
        old.set(String(raw), (old.get(String(raw)) ?? 0) + 1);
        findings.push({ key: `${label(ds)}|${id}|stale`, msg: `${label(ds)}: row ${id} ${field} ${raw} older than ${ds.maxAgeDays}d` });
      }
    });
    if (missing.length) reasons.push(`${label(ds)}: ${missing.length} row(s) with no valid ${field}: ${cap(missing, 5).join(", ")}`);
    if (old.size) {
      const n = [...old.values()].reduce((a, b) => a + b, 0);
      const dates = [...old.keys()].sort();
      reasons.push(`${label(ds)}: ${n} row(s) older than ${ds.maxAgeDays}d (oldest ${dates[0]}; ${cap(dates.map((d) => `${d} x${old.get(d)}`), 4).join(", ")})`);
    }
  }
  return reasons.length ? { status: "FAIL", reasons, checked: `${total} rows`, findings } : pass(`${total} rows in ${cfg.datasets.length} dataset(s)`);
};
