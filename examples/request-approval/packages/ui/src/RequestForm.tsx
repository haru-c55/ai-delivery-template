import type { DomainErrorCode } from "@app/domain";
import { useId, useState } from "react";

type Props = {
  initial?: { title: string; reason: string };
  error?: DomainErrorCode | undefined;
  onSubmit: (input: { title: string; reason: string }) => void;
};

const MESSAGE: Partial<Record<DomainErrorCode, string>> = {
  TITLE_REQUIRED: "件名を入力してください",
  REASON_REQUIRED: "申請の理由を入力してください",
};

export function RequestForm({ initial, error, onSubmit }: Props) {
  const [title, setTitle] = useState(initial?.title ?? "");
  const [reason, setReason] = useState(initial?.reason ?? "");
  const id = useId();
  const message = (code: DomainErrorCode) =>
    error === code && (
      <p id={`${id}-error`} className="error" role="alert">
        {MESSAGE[code]}
      </p>
    );
  return (
    <main className="request">
      <header>
        <h1>申請の作成</h1>
      </header>
      <form
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          onSubmit({ title, reason });
        }}
      >
        <label htmlFor={`${id}-title`}>件名（必須）</label>
        <input
          id={`${id}-title`}
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          aria-invalid={error === "TITLE_REQUIRED"}
          aria-describedby={error === "TITLE_REQUIRED" ? `${id}-error` : undefined}
        />
        {message("TITLE_REQUIRED")}
        <label htmlFor={`${id}-reason`}>申請の理由（必須）</label>
        <textarea
          id={`${id}-reason`}
          rows={3}
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          aria-invalid={error === "REASON_REQUIRED"}
          aria-describedby={error === "REASON_REQUIRED" ? `${id}-error` : undefined}
        />
        {message("REASON_REQUIRED")}
        <div className="actions">
          <button type="submit">提出する</button>
        </div>
      </form>
    </main>
  );
}
