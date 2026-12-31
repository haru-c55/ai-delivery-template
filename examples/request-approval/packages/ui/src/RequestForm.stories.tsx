import type { Meta, StoryObj } from "@storybook/react-vite";
import { RequestForm } from "./RequestForm.tsx";

const meta = {
  title: "画面/SCR-002 申請の作成",
  component: RequestForm,
  args: { onSubmit: () => {} },
} satisfies Meta<typeof RequestForm>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Empty: Story = { name: "入力する前" };
export const TitleMissing: Story = {
  name: "件名が空のまま提出した",
  args: { initial: { title: "", reason: "画面の確認に使う端末が足りないため" }, error: "TITLE_REQUIRED" },
};
