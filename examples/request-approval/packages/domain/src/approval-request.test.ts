import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { type ApprovalRequest, type Result, decide, draft, submit } from "./index.ts";

const at = new Date("2027-01-05T09:00:00Z");
const base = { id: "r1", applicantId: "applicant", title: "備品の購入", reason: "在庫がないため" };

function unwrap<T>(result: Result<T>): T {
  assert.ok(result.ok, "成功するはずの操作が失敗した");
  return result.value;
}
const submitted = (): ApprovalRequest => unwrap(submit(draft(base), { actorId: "applicant", at }));

describe("REQ-001 申請を提出する", () => {
  test("下書きを提出すると承認待ちになる", () => {
    assert.equal(submitted().status, "submitted");
  });
  test("件名が空なら提出できない", () => {
    const result = submit(draft({ ...base, title: "  " }), { actorId: "applicant", at });
    assert.deepEqual(result, { ok: false, error: "TITLE_REQUIRED" });
  });
  test("理由が空なら提出できない", () => {
    const result = submit(draft({ ...base, reason: "" }), { actorId: "applicant", at });
    assert.deepEqual(result, { ok: false, error: "REASON_REQUIRED" });
  });
  test("本人以外は提出できない", () => {
    const result = submit(draft(base), { actorId: "other", at });
    assert.deepEqual(result, { ok: false, error: "NOT_APPLICANT" });
  });
});

describe("REQ-002 申請を承認または却下する", () => {
  test("承認すると、判断者と日時が残る（NFR-001）", () => {
    const value = unwrap(decide(submitted(), { result: "approved", approverId: "boss", at }));
    assert.ok(value.status === "approved");
    assert.deepEqual(value.decision, { result: "approved", approverId: "boss", decidedAt: at });
  });
  test("理由があれば却下でき、理由が残る", () => {
    const value = unwrap(
      decide(submitted(), { result: "rejected", approverId: "boss", at, reason: "予算超過" }),
    );
    assert.ok(value.status === "rejected");
    assert.equal(value.decision.reason, "予算超過");
  });
  test("理由なしでは却下できない", () => {
    const result = decide(submitted(), { result: "rejected", approverId: "boss", at, reason: " " });
    assert.deepEqual(result, { ok: false, error: "DECISION_REASON_REQUIRED" });
  });
  test("自分の申請は判断できない", () => {
    const result = decide(submitted(), { result: "approved", approverId: "applicant", at });
    assert.deepEqual(result, { ok: false, error: "SELF_APPROVAL" });
  });
  test("判断済みの申請は、もう一度判断できない", () => {
    const done = unwrap(decide(submitted(), { result: "approved", approverId: "boss", at }));
    const result = decide(done, { result: "rejected", approverId: "boss", at, reason: "変更" });
    assert.deepEqual(result, { ok: false, error: "INVALID_STATE" });
  });
});
