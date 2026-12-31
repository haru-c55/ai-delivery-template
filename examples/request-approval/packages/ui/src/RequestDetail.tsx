import type { ApprovalRequest, Decision, DomainErrorCode } from "@app/domain";
import { type ReactNode, useId, useState } from "react";

const STATUS_LABEL: Record<ApprovalRequest["status"], string> = {
  draft: "下書き",
  submitted: "承認待ち",
  approved: "承認済み",
  rejected: "却下",
};

export const ERROR_MESSAGE: Record<DomainErrorCode, string> = {
  TITLE_REQUIRED: "件名を入力してください",
  REASON_REQUIRED: "申請の理由を入力してください",
  DECISION_REASON_REQUIRED: "却下の理由を入力してください",
  NOT_APPLICANT: "申請者本人だけが提出できます",
  SELF_APPROVAL: "自分の申請は承認できません",
  INVALID_STATE: "この操作は現在の状態ではできません",
};

type Props = {
  request: ApprovalRequest;
  currentUserId: string;
  error?: DomainErrorCode | undefined;
  onDecide: (input: { result: Decision["result"]; reason: string }) => void;
};

export function RequestDetail({ request, currentUserId, error, onDecide }: Props) {
  const [reason, setReason] = useState("");
  const reasonId = useId();
  const errorId = useId();
  const decision = "decision" in request ? request.decision : undefined;

  let action: ReactNode = null;
  if (request.status === "submitted" && request.applicantId === currentUserId) {
    action = <p>{ERROR_MESSAGE.SELF_APPROVAL}</p>;
  } else if (request.status === "submitted") {
    action = (
      <form onSubmit={(event) => event.preventDefault()}>
        <label htmlFor={reasonId}>理由（却下するときは必須）</label>
        <textarea
          id={reasonId}
          rows={3}
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          aria-invalid={error === "DECISION_REASON_REQUIRED"}
          aria-describedby={error ? errorId : undefined}
        />
        {error && (
          <p id={errorId} className="error" role="alert">
            {ERROR_MESSAGE[error]}
          </p>
        )}
        <div className="actions">
          <button type="button" onClick={() => onDecide({ result: "approved", reason })}>
            承認する
          </button>
          <button
            type="button"
            className="danger"
            onClick={() => onDecide({ result: "rejected", reason })}
          >
            却下する
          </button>
        </div>
      </form>
    );
  }

  return (
    <main className="request">
      <header>
        <h1>{request.title}</h1>
        <span className="status" data-status={request.status}>
          {STATUS_LABEL[request.status]}
        </span>
      </header>
      <dl>
        <dt>申請者</dt>
        <dd>{request.applicantId}</dd>
        <dt>申請の理由</dt>
        <dd>{request.reason}</dd>
        {decision && (
          <>
            <dt>判断した人</dt>
            <dd>{decision.approverId}</dd>
            {decision.reason && (
              <>
                <dt>判断の理由</dt>
                <dd>{decision.reason}</dd>
              </>
            )}
          </>
        )}
      </dl>
      {action}
    </main>
  );
}

export function RequestDetailLoading() {
  return (
    <main className="request" aria-busy="true">
      <p role="status">申請を読み込んでいます</p>
    </main>
  );
}

export function RequestDetailError({ onRetry }: { onRetry: () => void }) {
  return (
    <main className="request">
      <p role="alert">申請を読み込めませんでした。時間をおいて、もう一度お試しください。</p>
      <button type="button" onClick={onRetry}>
        もう一度読み込む
      </button>
    </main>
  );
}
