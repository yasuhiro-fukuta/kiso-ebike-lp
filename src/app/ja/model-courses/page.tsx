import type { Metadata } from "next";
import { MessageCircle } from "lucide-react";
import { WHATSAPP_URL_JA } from "../../site";
import { SiteNav, SiteFooter, FloatBook } from "../../chrome";

export const metadata: Metadata = {
  title: "木曽谷のモデルコース | Kiso Ride",
  description:
    "木曽谷のモデルコース4つ。夏の冷たい川と高標高サイクリング、静かな冬の日本旅行、2日でひのきがさチャレンジ、与川の日帰り山籠り体験。",
  alternates: { canonical: "/ja/model-courses" },
  openGraph: {
    type: "website",
    url: "https://nakasendo-ebike.com/ja/model-courses",
    siteName: "Kiso Ride",
    title: "木曽谷のモデルコース",
    description:
      "木曽谷の過ごし方を4つ。あなたに合うコースを選んでください。",
    locale: "ja_JP",
    images: ["/assets/tour/swim.jpg"],
  },
};

type Day = { label: string; place: string; season: string; detail: string };
type Course = {
  no: number;
  title: string;
  target: string;
  days: Day[];
  photo?: { src: string; alt: string; caption: string };
  wanted?: string;
};

const COURSES: Course[] = [
  {
    no: 1,
    title: "夏でも日本を楽しみたい？冷たい川と高標高サイクリング",
    target: "サイクリスト",
    days: [
      {
        label: "Day 1",
        place: "阿寺渓谷、柿其渓谷、岩倉川",
        season: "夏",
        detail:
          "Japan Alps Cycling Roadのコースに則ったコース。阿寺渓谷でダイブ、柿其渓谷で滝を見て、岩倉川で泳ぐ。",
      },
      {
        label: "Day 2",
        place: "蘭、清内路峠",
        season: "夏",
        detail: "Japan Alps Cycling Roadのコースに則ったコース。",
      },
    ],
    photo: {
      src: "/assets/tour/swim.jpg",
      alt: "阿寺渓谷のエメラルドの淵を見下ろす花崗岩の上",
      caption: "夏の阿寺渓谷。",
    },
  },
  {
    no: 2,
    title: "静かな冬の日本旅行",
    target: "人混みがとにかく苦手な人",
    days: [
      {
        label: "Day 1",
        place: "馬籠峠",
        season: "冬",
        detail:
          "ガイドと共に、雪道の馬籠峠をスノーシュー。お店はガイドが予約。",
      },
      {
        label: "Day 2",
        place: "田立",
        season: "冬",
        detail:
          "田立の和紙の家で、その日のうちに和紙をすいて持ち帰り。",
      },
    ],
    photo: {
      src: "/assets/morning/winter.jpg",
      alt: "雪の岩のあいだを落ちる冬の滝",
      caption: "冬の谷。",
    },
  },
  {
    no: 3,
    title: "2日でひのきがさチャレンジ",
    target: "手先が器用な人",
    days: [
      {
        label: "Day 1＆2",
        place: "蘭",
        season: "夏または冬",
        detail:
          "通訳付きで、ひのきがさの工場にこもって、ひのきがさをつくる。",
      },
    ],
    photo: {
      src: "/assets/gear/straw-hat.jpg",
      alt: "木の台に置かれた、編んだひのきがさ",
      caption: "ひのきがさ。",
    },
  },
  {
    no: 4,
    title: "日帰り山籠り体験",
    target: "カジュアルハイカー",
    days: [
      {
        label: "日帰り",
        place: "与川",
        season: "通年",
        detail:
          "与川道を登り、そこで暮らす人の暮らし方を体験する。その後、車で根ノ上峠をくだり、野尻まで送る。",
      },
    ],
    wanted: "与川道・与川の暮らし",
  },
];

export default function ModelCoursesPageJa() {
  return (
    <div className="lp">
      <SiteNav />

      <FloatBook href={WHATSAPP_URL_JA}>
        <MessageCircle size={18} /> WhatsAppで問い合わせ
      </FloatBook>

      {/* PAGE HEAD */}
      <header className="page-head">
        <span className="eyebrow">モデルコース · 木曽谷</span>
        <h1>
          木曽谷の<em>モデルコース。</em>
        </h1>
        <p>
          木曽谷の過ごし方を4つ。それぞれ、どんな人に向くか・どこへ行くか・どの季節かを書いています。あなたに合うコースを選んでください。
        </p>
      </header>

      {/* THE FOUR COURSES */}
      <section className="plans" id="courses">
        {COURSES.map((c) => (
          <div className="plan" id={`course-${c.no}`} key={c.no}>
            <div>
              <span className="plan-kicker">コース {c.no}</span>
              <h3>{c.title}</h3>
              <div className="plan-ja">ターゲット:{c.target}</div>
              {c.days.map((d) => (
                <div key={d.label} style={{ marginBottom: "1.4rem" }}>
                  <p style={{ marginBottom: "0.4rem" }}>
                    <strong>{d.label}</strong>
                  </p>
                  <p style={{ marginBottom: "0.2rem" }}>
                    <strong>場所:</strong> {d.place}
                  </p>
                  <p style={{ marginBottom: "0.2rem" }}>
                    <strong>季節:</strong> {d.season}
                  </p>
                  <p>
                    <strong>詳細:</strong> {d.detail}
                  </p>
                </div>
              ))}
            </div>
            {c.photo ? (
              <figure className="page-head-visual">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={c.photo.src} alt={c.photo.alt} />
                <figcaption>{c.photo.caption}</figcaption>
              </figure>
            ) : (
              <div className="img-wanted">
                <span className="iw-tag">写真準備中</span>
                <span className="iw-note">{c.wanted}</span>
              </div>
            )}
          </div>
        ))}
      </section>

      {/* QUESTIONS */}
      <div className="pay-sec">
        <div className="pay-notify">
          <p>
            <strong>
              コースについて知りたいことは、WhatsAppでお気軽にどうぞ。
            </strong>
          </p>
          <a
            href={WHATSAPP_URL_JA}
            target="_blank"
            rel="noopener noreferrer"
            className="stay-cta"
          >
            <MessageCircle size={16} /> WhatsAppでメッセージを送る
          </a>
        </div>
      </div>

      <SiteFooter />
    </div>
  );
}
