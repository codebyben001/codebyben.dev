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

const TERMINAL_OUTCOMES = new Set(["pass", "fail", "skipped", "aborted", "missing"]);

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

function isInteger(value) {
  return Number.isInteger(value);
}

export function hasPositiveFailCount(observation) {
  for (const line of String(observation ?? "").split(/\r?\n/)) {
    const match = line.trim().match(/^(?:#|ℹ)\s*fail\s+(\d+)$/);
    if (match && Number(match[1]) > 0) return true;
  }
  return false;
}

function tapHasPositiveFail(observation) {
  return hasPositiveFailCount(observation);
}

function nonblank(value) {
  return typeof value === "string" && value.trim().length > 0;
}

export function hasFailureMarker(observation) {
  return String(observation ?? "")
    .split(/\r?\n/)
    .some((line) => /^(?:not ok\b|✖(?:\s|$))/.test(line.trim()));
}

function tapNotOk(observation) {
  return hasFailureMarker(observation);
}

function hasTerminatingSignal(entry) {
  return typeof entry?.signal === "string" && entry.signal.trim().length > 0;
}

function typedFieldsPresent(entry) {
  return (
    entry?.checkId !== undefined ||
    entry?.executed !== undefined ||
    entry?.sourceId !== undefined ||
    entry?.revision !== undefined ||
    entry?.outcome !== undefined ||
    entry?.exitCode !== undefined ||
    entry?.signal !== undefined ||
    entry?.executedCount !== undefined ||
    entry?.failureCount !== undefined
  );
}

export function observedFailure(entry) {
  if (!entry || entry.kind !== "observed") return false;
  if (isInteger(entry.failureCount) && entry.failureCount > 0) return true;
  if (entry.outcome === "fail") return true;
  if (isInteger(entry.exitCode) && entry.exitCode !== 0) return true;
  if (hasTerminatingSignal(entry)) return true;
  if (tapHasPositiveFail(entry.observation)) return true;
  if (tapNotOk(entry.observation)) return true;
  return false;
}

function typedPass(record, check, entry) {
  if (!entry || entry.kind !== "observed") return false;
  if (observedFailure(entry)) return false;
  if (entry.checkId !== check.id) return false;
  if (entry.scope !== record.scope) return false;
  if (entry.executed !== true) return false;
  if (!nonblank(entry.sourceId)) return false;
  if (entry.revision !== record.revision) return false;
  if (entry.outcome !== "pass") return false;
  if (!TERMINAL_OUTCOMES.has(entry.outcome)) return false;
  if (hasTerminatingSignal(entry)) return false;
  if (!isInteger(entry.exitCode) || entry.exitCode !== 0) return false;
  if (!isInteger(entry.executedCount) || entry.executedCount <= 0) return false;
  if (!isInteger(entry.failureCount) || entry.failureCount !== 0) return false;
  return true;
}

function supportingObserved(record, check) {
  return citedEvidence(record, check).filter((entry) => typedPass(record, check, entry));
}

function unverifiedOnly(record, check) {
  return supportingObserved(record, check).length === 0;
}

function incompleteTyped(entry) {
  if (!entry || entry.kind !== "observed") return false;
  if (!typedFieldsPresent(entry)) return false;
  if (observedFailure(entry)) return false;
  if (entry.outcome === "aborted" || entry.outcome === "skipped" || entry.outcome === "missing") {
    return true;
  }
  if (entry.executed === false) return true;
  if (isInteger(entry.executedCount) && entry.executedCount <= 0) return true;
  return false;
}

export function classifyCheckEvidence(record, check) {
  if (!check) return "incomplete";
  if (observedFailureCited(record, check)) return "fail";
  if (check.status === "fail") return "fail";
  if (check.status !== "pass") return "incomplete";
  const citedTyped = citedEvidence(record, check).filter(
    (entry) => entry.kind === "observed" && typedFieldsPresent(entry),
  );
  const current = currentCheckObservations(record, check);
  const incomplete = [...citedTyped, ...current].some(
    (entry) =>
      incompleteTyped(entry) ||
      (typedFieldsPresent(entry) && !typedPass(record, check, entry) && !observedFailure(entry)),
  );
  if (incomplete) return "incomplete";
  if (unverifiedOnly(record, check)) return "unverified";
  return "pass";
}

function currentCheckObservations(record, check) {
  return (record.evidence ?? []).filter((entry) => {
    if (!entry || entry.kind !== "observed") return false;
    if (entry.checkId !== check.id) return false;
    if (entry.scope !== record.scope) return false;
    if (entry.revision !== record.revision) return false;
    if (!nonblank(entry.sourceId)) return false;
    return typedFieldsPresent(entry);
  });
}

function observedFailureCited(record, check) {
  return (
    citedEvidence(record, check).some((entry) => observedFailure(entry)) ||
    currentCheckObservations(record, check).some((entry) => observedFailure(entry))
  );
}

function requiredObservedFailure(record) {
  const checks = record?.details?.checks ?? [];
  return checks.some((check) => {
    if (!(
      check.required === true ||
      check.id === "checkpoint" ||
      REQUIRED_CHECK_IDS.includes(check.id)
    )) {
      return false;
    }
    return observedFailureCited(record, check);
  });
}

export function expectedVerifyOutcome(record, options = {}) {
  if (options.observedStop === true) return "BLOCK";
  const checks = record?.details?.checks ?? [];
  const byId = checkMap(record);
  const revision = record?.revision;
  const endingRevision = options.endingRevision ?? revision;

  if (requiredObservedFailure(record)) return "BLOCK";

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
      if (classifyCheckEvidence(record, check) !== "pass") return "INCOMPLETE";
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
  for (const entry of record.evidence ?? []) {
    if (entry?.sourceId !== undefined && !nonblank(entry.sourceId)) {
      errors.push(`blank sourceId ${entry.id ?? "unknown"}`);
    }
  }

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
      classifyCheckEvidence(record, check) === "unverified" &&
      record.outcome === "READY_FOR_REVIEW"
    ) {
      errors.push(`unverified evidence ${check.id}`);
    }
    if (observedFailureCited(record, check) && check.status === "pass") {
      errors.push(`observed check contradiction ${check.id}`);
    }
    if (observedFailureCited(record, check) && record.outcome !== "BLOCK") {
      errors.push(`observed failure ${check.id} cannot be ${record.outcome}`);
    }
    if (
      (check.required === true || check.id === "checkpoint") &&
      check.status === "fail" &&
      record.outcome !== "BLOCK"
    ) {
      errors.push(`failed check ${check.id} cannot be ${record.outcome}`);
    }
    if (
      (check.required === true || check.id === "checkpoint") &&
      check.status === "missing" &&
      observedFailureCited(record, check) &&
      record.outcome !== "BLOCK" &&
      record.outcome !== "INCOMPLETE"
    ) {
      errors.push(`missing check ${check.id} hid an observed failure`);
    }
    if (record.outcome === "READY_FOR_REVIEW" && check.status === "pass") {
      if (classifyCheckEvidence(record, check) === "incomplete") {
        errors.push(`typed evidence ${check.id} is incomplete`);
      }
    }
  }

  const expected = expectedVerifyOutcome(record, options);
  if (expected === "BLOCK" && record.outcome !== "BLOCK") {
    errors.push(`stop requires BLOCK, not ${record.outcome}`);
  }
  if (record.outcome === "REPORTED") {
    errors.push(`verify cannot return REPORTED`);
  }
  if (
    (record.outcome === "READY_FOR_REVIEW" || record.outcome === "REPORTED") &&
    expected !== record.outcome
  ) {
    errors.push(`outcome ${record.outcome} is ${expected}`);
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
