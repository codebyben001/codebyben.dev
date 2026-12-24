export const CHECK_IDS = ["review", "retained", "correctness", "checkpoint", "proof"];
export const REQUIRED_CHECK_IDS = ["review", "correctness", "proof"];

const UNTRUSTED_FIELDS = [
  "approval",
  "approved",
  "humanApproved",
  "release",
  "releasePermission",
  "ready",
];

export function uniqueIds(values) {
  return values.length === new Set(values).size;
}

function checkMap(record) {
  const map = new Map();
  for (const check of record?.details?.checks ?? []) {
    if (!map.has(check.id)) map.set(check.id, check);
  }
  return map;
}

function citedEvidence(record, check) {
  const byId = new Map((record.evidence ?? []).map((entry) => [entry.id, entry]));
  return (check?.evidenceIds ?? []).map((id) => byId.get(id)).filter(Boolean);
}

function reportedOnly(record, check) {
  const cited = citedEvidence(record, check);
  return cited.length > 0 && cited.every((entry) => entry.kind === "reported");
}

function unverifiedOnly(record, check) {
  const cited = citedEvidence(record, check);
  return cited.length > 0 && cited.every((entry) => entry.kind !== "observed");
}

function observedFailureCited(record, check) {
  return citedEvidence(record, check).some((entry) => {
    if (entry.kind !== "observed") return false;
    const text = String(entry.observation ?? "");
    if (/\bnot failure\b/i.test(text)) return false;
    return (
      /\b(?:failed|failure)\b/i.test(text) &&
      /\b(?:test|tests|command|check|correctness)\b/i.test(text)
    );
  });
}

export function expectedVerifyOutcome(record, options = {}) {
  if (options.observedStop === true) return "BLOCK";
  const checks = record?.details?.checks ?? [];
  const byId = checkMap(record);
  const revision = record?.revision;
  const endingRevision = options.endingRevision ?? revision;

  const requiredFail = checks.some(
    (entry) => (entry.required === true || entry.id === "checkpoint") && entry.status === "fail",
  );
  if (requiredFail || byId.get("checkpoint")?.status === "fail") return "BLOCK";

  if (!revision || revision === "unknown" || options.staleInput === true) return "INCOMPLETE";
  if (endingRevision !== revision) return "INCOMPLETE";
  if (!Array.isArray(record.evidence) || record.evidence.length === 0) return "INCOMPLETE";

  for (const id of CHECK_IDS) {
    const check = byId.get(id);
    if (!check) return "INCOMPLETE";
    if (check.revision !== revision) return "INCOMPLETE";
    if (check.required === true && check.status === "missing") return "INCOMPLETE";
    if (check.required === true && check.status === "na") return "INCOMPLETE";
    if (check.status === "pass") {
      if (!Array.isArray(check.evidenceIds) || check.evidenceIds.length === 0) return "INCOMPLETE";
      if (observedFailureCited(record, check)) return "BLOCK";
      if (
        unverifiedOnly(record, check) &&
        !(reportedOnly(record, check) && options.reportedVerified === true)
      ) {
        return "INCOMPLETE";
      }
    }
  }

  for (const id of REQUIRED_CHECK_IDS) {
    if (byId.get(id)?.status !== "pass") return "INCOMPLETE";
  }
  if (byId.get("proof")?.status !== "pass") return "INCOMPLETE";
  return "READY_FOR_REVIEW";
}

export function semanticErrors(record, options = {}) {
  const errors = [];
  if (!record || typeof record !== "object") {
    errors.push("record is missing");
    return errors;
  }

  for (const key of Object.keys(record)) {
    if (UNTRUSTED_FIELDS.includes(key)) errors.push(`untrusted field ${key}`);
  }

  const evidenceIds = (record.evidence ?? []).map((entry) => entry?.id);
  if (!uniqueIds(evidenceIds)) errors.push("duplicate evidence ids");
  const evidenceSet = new Set(evidenceIds);

  if (record.job !== "verify") return errors;

  const checks = record.details?.checks ?? [];
  const checkIds = checks.map((entry) => entry?.id);
  if (!uniqueIds(checkIds)) errors.push("duplicate check ids");
  for (const id of CHECK_IDS) {
    const count = checkIds.filter((entry) => entry === id).length;
    if (count !== 1) errors.push(`expected exactly one ${id} check`);
  }

  for (const check of checks) {
    for (const id of check.evidenceIds ?? []) {
      if (!evidenceSet.has(id)) errors.push(`unresolved evidence ${id}`);
    }
    if (
      record.outcome === "READY_FOR_REVIEW" &&
      check.status === "pass" &&
      check.revision !== record.revision
    ) {
      errors.push(`mismatched revision ${check.id}`);
    }
    if (
      check.status === "pass" &&
      unverifiedOnly(record, check) &&
      record.outcome === "READY_FOR_REVIEW"
    ) {
      errors.push(`unverified evidence ${check.id}`);
    }
    if (check.status === "pass" && observedFailureCited(record, check)) {
      errors.push(`observed check contradiction ${check.id}`);
    }
    if (
      (check.required === true || check.id === "checkpoint") &&
      check.status === "fail" &&
      record.outcome !== "BLOCK"
    ) {
      errors.push(`failed check ${check.id} cannot be ${record.outcome}`);
    }
  }

  const expected = expectedVerifyOutcome(record, options);
  if (expected === "BLOCK" && record.outcome !== "BLOCK") {
    errors.push(`stop requires BLOCK, not ${record.outcome}`);
  }

  if (record.outcome === "READY_FOR_REVIEW") {
    if (!Array.isArray(record.evidence) || record.evidence.length === 0) {
      errors.push("ready record has no evidence");
    }
    if (expected !== "READY_FOR_REVIEW") {
      errors.push(`ready record is ${expected}`);
    }
    for (const id of REQUIRED_CHECK_IDS) {
      const check = checks.find((entry) => entry.id === id);
      if (!check || check.status !== "pass") errors.push(`ready record missing pass ${id}`);
    }
  }

  if (record.details?.humanRequired !== true) errors.push("humanRequired must stay true");
  return errors;
}
