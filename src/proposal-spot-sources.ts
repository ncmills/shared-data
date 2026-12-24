/**
 * proposal-spot-sources.ts — the source record every live spot is checked against.
 *
 * A spot is CONFIRMED on a date only when the official page, opened that day,
 * states every claim the spot makes (permit needed or not, with and without a
 * photographer, fee, lead time), and each claim has the page address and the
 * sentence. Anything else is UNCONFIRMED: no `verifiedOn`, `unconfirmed: true`,
 * and a reason. A row never has both, and a dated row never lacks a source.
 *
 * The record lives in data/proposal-spot-research/spot-sources-<date>.json and is
 * applied in two places, the same function both times: the ingest (so the
 * generated file carries it) and the shared-data merge (so the hand-authored
 * rows carry it too). Regenerating the ingest therefore cannot undo it.
 *
 * Built by scripts/build-spot-sources-2026-12-24.py, which matches every
 * sentence word for word against the page as fetched that day.
 */

import type { ProposalSpot, VerifiedSource } from "./proposal-spots";

export interface SourceRecord {
  status: "confirmed" | "unconfirmed";
  claims?: VerifiedSource[];
  unconfirmedReason?: string;
  /** Optional: the stored fee wording, corrected to what the page states. */
  fee?: string;
  /** Optional: the permit quote, corrected to the page's own order. */
  permitVerbatim?: string;
  /** Optional: true when the page bans or closes the spot to proposals. */
  ban?: boolean;
}

export interface SourceFile {
  checkedOn: string;
  method?: string;
  rows: Record<string, SourceRecord>;
}

const isHttp = (u: unknown): boolean => typeof u === "string" && /^https?:\/\//.test(u);
const isText = (s: unknown): boolean => typeof s === "string" && s.trim().length > 0;

/**
 * Apply one row's record. Returns a new spot; the input is not mutated.
 * Throws when the record itself is malformed, so a bad file fails the build.
 */
export function applySourceRecord(
  spot: ProposalSpot,
  rec: SourceRecord | undefined,
  checkedOn: string,
): ProposalSpot {
  const next: ProposalSpot = { ...spot };
  delete next.verifiedOn;
  delete next.verifiedSources;
  delete next.unconfirmed;
  delete next.unconfirmedReason;

  if (!rec) {
    next.unconfirmed = true;
    next.unconfirmedReason = `no source record for this spot (checked ${checkedOn})`;
    return next;
  }

  if (rec.fee !== undefined) next.fee = rec.fee;
  if (rec.permitVerbatim !== undefined && next.permit?.fact) {
    next.permit = { ...next.permit, fact: { ...next.permit.fact, verbatim: rec.permitVerbatim } };
  }

  if (rec.status === "unconfirmed") {
    if (!isText(rec.unconfirmedReason)) {
      throw new Error(`${spot.id}: unconfirmed record needs an unconfirmedReason`);
    }
    next.unconfirmed = true;
    next.unconfirmedReason = rec.unconfirmedReason;
    return next;
  }

  if (rec.status !== "confirmed") {
    throw new Error(`${spot.id}: status must be "confirmed" or "unconfirmed"`);
  }
  const claims = rec.claims ?? [];
  if (claims.length === 0) {
    throw new Error(`${spot.id}: a confirmed spot needs at least one sourced claim`);
  }
  for (const c of claims) {
    if (!isText(c.claim) || !isHttp(c.url) || !isText(c.sentence)) {
      throw new Error(`${spot.id}: claim "${c.claim}" needs a claim name, an http(s) url and a sentence`);
    }
  }
  next.verifiedOn = checkedOn;
  next.verifiedSources = claims.map((c) => ({ claim: c.claim, url: c.url, sentence: c.sentence }));
  return next;
}

/**
 * Why a spot's verification fields break the rule, or null when they hold.
 * "Either dated with a source per claim, or unconfirmed with a reason, never both."
 */
export function verificationProblem(spot: ProposalSpot): string | null {
  const dated = spot.verifiedOn !== undefined;
  const marked = spot.unconfirmed === true;
  if (dated && marked) return `${spot.id}: has verifiedOn and unconfirmed, must have one`;
  if (!dated && !marked) return `${spot.id}: has neither verifiedOn nor unconfirmed`;
  if (marked) {
    if (!isText(spot.unconfirmedReason)) return `${spot.id}: unconfirmed without a reason`;
    if (spot.verifiedSources && spot.verifiedSources.length > 0) {
      return `${spot.id}: unconfirmed but carries verifiedSources`;
    }
    return null;
  }
  const srcs = spot.verifiedSources ?? [];
  if (srcs.length === 0) return `${spot.id}: verifiedOn without any verifiedSources`;
  for (const s of srcs) {
    if (!isText(s.claim) || !isHttp(s.url) || !isText(s.sentence)) {
      return `${spot.id}: verifiedSources entry for "${s.claim}" is incomplete`;
    }
  }
  return null;
}

/** Apply a whole source file to a list of spots, then check every row. */
export function applySourceFile(spots: ProposalSpot[], file: SourceFile): ProposalSpot[] {
  const out = spots.map((s) => applySourceRecord(s, file.rows[s.id], file.checkedOn));
  const problems = out.map(verificationProblem).filter((p): p is string => p !== null);
  if (problems.length > 0) {
    throw new Error(`spot sources: ${problems.length} row(s) break the rule: ${problems.slice(0, 5).join("; ")}`);
  }
  return out;
}
