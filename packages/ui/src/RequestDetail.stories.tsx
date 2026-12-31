import { type ApprovalRequest, type DomainErrorCode, decide } from "@app/domain";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { RequestDetail, RequestDetailError, RequestDetailLoading } from "./RequestDetail.tsx";

const at = new Date("2027-01-05T09:00:00Z");
const waiting: ApprovalRequest = {
  id: "r1",
  applicantId: "佐藤",
  title: "検証用モニターの購入",
  reason: "画面の確認に使う端末が足りないため",
  status: "submitted",
  submittedAt: at,
};

/** 実際のドメインのルールで動くモック。通信はしない。 */
function Playground({ request: initial, currentUserId }: { request: ApprovalRequest; currentUserId: string }) {
  const [request, setRequest] = useState(initial);
  const [error, setError] = useState<DomainErrorCode>();
  return (
    <RequestDetail
      request={request}
      currentUserId={currentUserId}
      error={error}
      onDecide={(input) => {
        const result = decide(request, { ...input, approverId: currentUserId, at });
        if (result.ok) setRequest(result.value);
        setError(result.ok ? undefined : result.error);
      }}
    />
  );
}

const meta = {
  title: "画面/SCR-001 申請の詳細",
  component: Playground,
  args: { request: waiting, currentUserId: "鈴木" },
} satisfies Meta<typeof Playground>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Waiting: Story = { name: "承認待ち（操作できる）" };
export const OwnRequest: Story = { name: "自分の申請", args: { currentUserId: "佐藤" } };
export const Approved: Story = {
  name: "承認済み",
  args: {
    request: { ...waiting, status: "approved", decision: { result: "approved", approverId: "鈴木", decidedAt: at } },
  },
};
export const Rejected: Story = {
  name: "却下",
  args: {
    request: {
      ...waiting,
      status: "rejected",
      decision: { result: "rejected", approverId: "鈴木", decidedAt: at, reason: "今期の予算を超えるため" },
    },
  },
};
export const Loading: Story = { name: "読み込み中", render: () => <RequestDetailLoading /> };
export const LoadError: Story = { name: "エラー", render: () => <RequestDetailError onRetry={() => {}} /> };
