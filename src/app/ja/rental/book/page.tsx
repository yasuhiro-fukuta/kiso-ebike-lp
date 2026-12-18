import type { Metadata } from "next";
import EbikeBookForm from "../../../rental/ebike-book-form";

export const metadata: Metadata = {
  title: "E-bikeレンタルの予約（空き状況を見てその場で予約・決済）| キソライド",
  description:
    "日付を選ぶと空いている台数が出て、そのまま予約・お支払いまで完了します。確認メールが届きます。",
  alternates: { languages: { en: "/rental/book", ja: "/ja/rental/book" } },
};

export default function Page() {
  return <EbikeBookForm lang="ja" />;
}
