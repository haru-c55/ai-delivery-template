import { type ApprovalRequest, type DomainErrorCode, decide, draft, submit } from "@app/domain";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { RequestDetail } from "./RequestDetail.tsx";
import { RequestForm } from "./RequestForm.tsx";

const at = new Date("2027-01-05T09:00:00Z");
const content = { title: "検証用モニターの購入", reason: "画面の確認に使う端末が足りないため" };
const base = { id: "r1", applicantId: "佐藤", ...content };
const waiting: ApprovalRequest = { ...base, status: "submitted", submittedAt: at };

type Props = { user: "佐藤" | "鈴木"; start?: ApprovalRequest; switchable?: boolean };

/** 業務の順に画面をつなぐ。実際のドメインのルールで動き、通信はしない。 */
function Flow({ user: initialUser, start, switchable }: Props) {
  const [user, setUser] = useState(initialUser);
  const [request, setRequest] = useState(start);
  const [error, setError] = useState<DomainErrorCode>();
  const apply = (result: ReturnType<typeof decide>) => {
    if (result.ok) setRequest(result.value);
    setError(result.ok ? undefined : result.error);
  };
  return (
    <>
      {switchable && (
        <p>
          <label>
            操作する人{" "}
            <select value={user} onChange={(event) => setUser(event.target.value as Props["user"])}>
              <option value="佐藤">佐藤（申請者）</option>
              <option value="鈴木">鈴木（承認者）</option>
            </select>
          </label>
        </p>
      )}
      {request ? (
        <RequestDetail
          request={request}
          currentUserId={user}
          error={error}
          onDecide={(input) => apply(decide(request, { ...input, approverId: user, at }))}
        />
      ) : (
        <RequestForm
          {...(switchable ? {} : { initial: content })}
          error={error}
          onSubmit={(input) => apply(submit(draft({ ...base, ...input }), { actorId: user, at }))}
        />
      )}
    </>
  );
}

const meta = { title: "流れ/申請から判断まで", component: Flow } satisfies Meta<typeof Flow>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Write: Story = { name: "1. 佐藤さんが申請を書いて提出する", args: { user: "佐藤" } };
export const Wait: Story = { name: "2. 提出すると、承認待ちになる", args: { user: "佐藤", start: waiting } };
export const Review: Story = { name: "3. 鈴木さんが内容を見て判断する", args: { user: "鈴木", start: waiting } };
export const Approved: Story = {
  name: "4-1. 承認した場合",
  args: { user: "佐藤", start: { ...waiting, status: "approved", decision: { result: "approved", approverId: "鈴木", decidedAt: at } } },
};
export const Rejected: Story = {
  name: "4-2. 理由を書いて却下した場合",
  args: {
    user: "佐藤",
    start: { ...waiting, status: "rejected", decision: { result: "rejected", approverId: "鈴木", decidedAt: at, reason: "今期の予算を超えるため" } },
  },
};
/** 触って確かめる用。配布資料には入れない。 */
export const Play: Story = { name: "最初から操作する", args: { user: "佐藤", switchable: true }, tags: ["no-print"] };
