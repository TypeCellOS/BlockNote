import Link from "next/link";
import React from "react";
import { HeroVideo } from "./HeroVideo";
import { TextLoop } from "./TextLoop";

export const Hero: React.FC = () => {
  const BADGES = [
    { icon: "⭐️", text: "100k+ weekly installs" },
    { icon: "🛡️", text: "100% Open source & self-hostable" },
    { icon: "✨", text: "AI Ready" },
  ];

  return (
    <div className="dark:bg-fd-background w-full bg-[#fdfbf7]">
      {/* Hero Section */}
      <section className="relative mx-auto grid w-full max-w-7xl items-center gap-10 px-6 py-24 lg:grid-cols-2 lg:gap-20">
        {/* Passive Neural Background */}
        <div>
          {/* Badge */}
          <TextLoop interval={5}>
            {BADGES.map((badge, index) => (
              <div
                key={index}
                className="bg-fd-card/60 mb-8 inline-flex items-center gap-2 rounded-full border border-purple-200 px-3 py-1 text-[11px] font-bold tracking-widest text-purple-700 uppercase backdrop-blur-sm dark:border-purple-800 dark:text-purple-300"
              >
                <span className="flex items-center gap-2">
                  <span className="text-sm">{badge.icon}</span>
                  {badge.text}
                </span>
              </div>
            ))}
          </TextLoop>

          <h1 className="text-fd-foreground mb-8 font-serif text-5xl leading-[1.05] tracking-tight text-balance md:text-7xl">
            Build a <span className="ai-gradient-text">Notion-style</span>{" "}
            editor in minutes.
          </h1>
          <p className="mb-10 max-w-lg text-lg leading-relaxed font-light text-stone-600 md:text-xl dark:text-stone-300">
            The <strong>AI-native</strong>, <strong>open source</strong> rich
            text editor for <strong>React</strong>. Add a{" "}
            <strong>fully customizable</strong> modern block-based editing
            experience to your product that users will love.
          </p>

          <div className="flex flex-wrap items-center gap-4">
            <Link
              href="/demo"
              className="group border-fd-border bg-fd-card text-fd-foreground flex items-center gap-2 rounded-xl border px-8 py-3.5 font-medium shadow-sm transition-all hover:border-purple-300 hover:shadow-lg dark:hover:border-purple-600"
            >
              <span>View Demo</span>
              <span className="transition-transform motion-safe:group-hover:translate-x-1">
                →
              </span>
            </Link>
            <Link
              href="/docs"
              className="text-fd-muted-foreground hover:text-fd-foreground flex items-center gap-2 rounded-xl px-6 py-3.5 font-medium transition-colors"
            >
              Documentation
            </Link>
          </div>
        </div>
        <div className="relative w-full md:mr-4 md:ml-auto lg:mt-12 lg:w-[85%]">
          <HeroVideo />
        </div>
      </section>
    </div>
  );
};
