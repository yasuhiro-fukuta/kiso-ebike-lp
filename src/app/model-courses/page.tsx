import type { Metadata } from "next";
import { MessageCircle } from "lucide-react";
import { WHATSAPP_URL } from "../site";
import { SiteNav, SiteFooter, FloatBook } from "../chrome";

export const metadata: Metadata = {
  title: "Kiso Valley Model Courses | Kiso Ride",
  description:
    "Four model courses through the Kiso Valley: cold rivers and high-altitude cycling in summer, a quiet winter trip, a two-day hinoki-gasa challenge, and a one-day mountain retreat in Yogawa.",
  alternates: { canonical: "/model-courses" },
  openGraph: {
    type: "website",
    url: "https://nakasendo-ebike.com/model-courses",
    siteName: "Kiso Ride",
    title: "Kiso Valley Model Courses",
    description:
      "Four ways to spend the Kiso Valley — pick the one that fits who you are.",
    locale: "en_US",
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
    title: "Want to enjoy Japan even in summer? Cold rivers and high-altitude cycling",
    target: "Cyclists",
    days: [
      {
        label: "Day 1",
        place: "Atera Gorge, Kakizore Gorge, Iwakura River",
        season: "Summer",
        detail:
          "A course based on the Japan Alps Cycling Road. Dive at the Atera Gorge, see the falls at the Kakizore Gorge, and swim in the Iwakura River.",
      },
      {
        label: "Day 2",
        place: "Araragi, Seinaiji Pass",
        season: "Summer",
        detail: "A course based on the Japan Alps Cycling Road.",
      },
    ],
    photo: {
      src: "/assets/tour/swim.jpg",
      alt: "Standing on granite above an emerald pool in the Atera Gorge",
      caption: "Atera Gorge in summer.",
    },
  },
  {
    no: 2,
    title: "A quiet winter trip in Japan",
    target: "People who really can't stand crowds",
    days: [
      {
        label: "Day 1",
        place: "Magome Pass",
        season: "Winter",
        detail:
          "Snowshoe over the snowy Magome Pass with a guide. Your guide makes the reservations at the places you stop.",
      },
      {
        label: "Day 2",
        place: "Tadachi",
        season: "Winter",
        detail:
          "At the washi house in Tadachi, make your own washi paper and take it home the same day.",
      },
    ],
    photo: {
      src: "/assets/morning/winter.jpg",
      alt: "A waterfall among snow-covered rocks in winter",
      caption: "Winter in the valley.",
    },
  },
  {
    no: 3,
    title: "The two-day hinoki-gasa challenge",
    target: "People who are good with their hands",
    days: [
      {
        label: "Day 1 & 2",
        place: "Araragi",
        season: "Summer or winter",
        detail:
          "With an interpreter, shut yourself away in a hinoki-gasa workshop and make your own hinoki-gasa (a woven hinoki hat).",
      },
    ],
    photo: {
      src: "/assets/gear/straw-hat.jpg",
      alt: "A woven hinoki-gasa hat resting on a wooden bench",
      caption: "A hinoki-gasa — a hat woven from thin strips of hinoki.",
    },
  },
  {
    no: 4,
    title: "A one-day mountain retreat",
    target: "Casual hikers",
    days: [
      {
        label: "Day trip",
        place: "Yogawa",
        season: "All year",
        detail:
          "Climb the Yogawa-michi and experience the way of life of the people who live there. Afterwards, you are driven down over the Nenoue Pass to Nojiri.",
      },
    ],
    wanted: "与川道・与川の暮らし",
  },
];

export default function ModelCoursesPage() {
  return (
    <div className="lp">
      <SiteNav />

      <FloatBook href={WHATSAPP_URL}>
        <MessageCircle size={18} /> Ask on WhatsApp
      </FloatBook>

      {/* PAGE HEAD */}
      <header className="page-head">
        <span className="eyebrow">Model courses · Kiso Valley</span>
        <h1>
          Kiso Valley <em>model courses.</em>
        </h1>
        <p>
          Four ways to spend the Kiso Valley. Each course says who it is
          for, where it goes and in which season — pick the one that fits
          you.
        </p>
      </header>

      {/* THE FOUR COURSES */}
      <section className="plans" id="courses">
        {COURSES.map((c) => (
          <div className="plan" id={`course-${c.no}`} key={c.no}>
            <div>
              <span className="plan-kicker">Course {c.no}</span>
              <h3>{c.title}</h3>
              <div className="plan-ja">For: {c.target}</div>
              {c.days.map((d) => (
                <div key={d.label} style={{ marginBottom: "1.4rem" }}>
                  <p style={{ marginBottom: "0.4rem" }}>
                    <strong>{d.label}</strong>
                  </p>
                  <p style={{ marginBottom: "0.2rem" }}>
                    <strong>Place:</strong> {d.place}
                  </p>
                  <p style={{ marginBottom: "0.2rem" }}>
                    <strong>Season:</strong> {d.season}
                  </p>
                  <p>
                    <strong>Details:</strong> {d.detail}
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
                <span className="iw-tag">Photo coming soon</span>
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
              Want to know more about a course? Send us a message on
              WhatsApp — we reply in English.
            </strong>
          </p>
          <a
            href={WHATSAPP_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="stay-cta"
          >
            <MessageCircle size={16} /> Message us on WhatsApp
          </a>
        </div>
      </div>

      <SiteFooter />
    </div>
  );
}
