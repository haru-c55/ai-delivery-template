/** 申請の集約。ルールは docs/02_domain/DOM-001-approval.md を参照。 */

export type Decision = {
  readonly result: "approved" | "rejected";
  readonly approverId: string;
  readonly decidedAt: Date;
  readonly reason?: string;
};

type Content = {
  readonly id: string;
  readonly applicantId: string;
  readonly title: string;
  readonly reason: string;
};

/** 状態ごとに持てる項目を分け、「承認済みなのに判断がない」といった形を作れなくする。 */
export type ApprovalRequest = Content &
  (
    | { readonly status: "draft" }
    | { readonly status: "submitted"; readonly submittedAt: Date }
    | {
        readonly status: "approved" | "rejected";
        readonly submittedAt: Date;
        readonly decision: Decision;
      }
  );

/** 意味と表示は docs/04_basic-design/ERR-001-errors.md を参照。 */
export type DomainErrorCode =
  | "TITLE_REQUIRED"
  | "REASON_REQUIRED"
  | "DECISION_REASON_REQUIRED"
  | "NOT_APPLICANT"
  | "SELF_APPROVAL"
  | "INVALID_STATE";

export type Result<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly error: DomainErrorCode };

const ok = <T>(value: T): Result<T> => ({ ok: true, value });
const fail = (error: DomainErrorCode): Result<never> => ({ ok: false, error });

export function draft(content: Content): ApprovalRequest {
  return { ...content, status: "draft" };
}

export function submit(
  request: ApprovalRequest,
  input: { readonly actorId: string; readonly at: Date },
): Result<ApprovalRequest> {
  if (request.status !== "draft") return fail("INVALID_STATE");
  if (input.actorId !== request.applicantId) return fail("NOT_APPLICANT");
  if (request.title.trim() === "") return fail("TITLE_REQUIRED");
  if (request.reason.trim() === "") return fail("REASON_REQUIRED");
  return ok({ ...request, status: "submitted", submittedAt: input.at });
}

export function decide(
  request: ApprovalRequest,
  input: {
    readonly result: Decision["result"];
    readonly approverId: string;
    readonly at: Date;
    readonly reason?: string;
  },
): Result<ApprovalRequest> {
  if (request.status !== "submitted") return fail("INVALID_STATE");
  if (input.approverId === request.applicantId) return fail("SELF_APPROVAL");
  const reason = input.reason?.trim();
  if (input.result === "rejected" && !reason) return fail("DECISION_REASON_REQUIRED");
  return ok({
    ...request,
    status: input.result,
    decision: {
      result: input.result,
      approverId: input.approverId,
      decidedAt: input.at,
      ...(reason ? { reason } : {}),
    },
  });
}
