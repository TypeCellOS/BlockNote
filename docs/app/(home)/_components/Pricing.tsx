import Link from "next/link";
import React from "react";
import { Sponsors } from "./Sponsors";

export const Pricing: React.FC = () => {
  return (
    <section className="from-fd-background to-fd-secondary bg-gradient-to-b py-24">
      <div className="mx-auto max-w-4xl px-6">
        {/* Header */}
        <div className="mb-12 text-center">
          <p className="mb-4 text-xs font-bold tracking-widest text-purple-600 uppercase dark:text-purple-300">
            Transparent pricing
          </p>
          <h2 className="text-fd-foreground mb-6 font-serif text-4xl md:text-5xl">
            Subscribe to BlockNote XL.
          </h2>
          <p className="text-fd-muted-foreground mx-auto max-w-2xl text-lg">
            BlockNote is 100% open source. Here&apos;s how licensing works.
          </p>
        </div>

        {/* Two-part explainer */}
        <div className="mb-12 grid gap-6 md:grid-cols-2">
          {/* Core */}
          <div className="border-fd-border bg-fd-card rounded-2xl border p-8">
            <div className="mb-4 flex items-center gap-3">
              <span className="text-2xl">💚</span>
              <h3 className="text-fd-foreground text-xl font-semibold">
                Core Editor
              </h3>
            </div>
            <p className="mb-6 text-stone-600 dark:text-stone-300">
              The majority of BlockNote (including all blocks, real-time
              collaboration, comments, and UI components) are liberally
              licensed.
            </p>
            <p className="mb-6 text-stone-600 dark:text-stone-300">
              Free to use in any project; personal, open source, or commercial.
            </p>
            <p className="text-sm font-medium text-green-600 dark:text-green-300">
              ✓ Free for everyone
            </p>
          </div>

          {/* XL */}
          <div className="rounded-2xl border border-purple-200 bg-purple-50/50 p-8 dark:border-purple-800 dark:bg-purple-950/40">
            <div className="mb-4 flex items-center gap-3">
              <span className="text-2xl">⚡</span>
              <h3 className="text-fd-foreground text-xl font-semibold">
                XL Packages
              </h3>
            </div>
            <p className="mb-4 text-stone-600 dark:text-stone-300">
              Advanced features like <strong>AI integration</strong>,{" "}
              <strong>PDF / Word / ODT exports</strong>, and{" "}
              <strong>multi-column layouts</strong>.
            </p>
            <p className="mb-6 text-stone-600 dark:text-stone-300">
              Free for open source projects under GPL-3.0. Closed source
              projects require a subscription.
            </p>
            <p className="text-sm font-medium text-purple-600 dark:text-purple-300">
              ✓ Free for open source
            </p>
          </div>
        </div>

        {/* CTA */}
        <div className="mb-16 text-center">
          <Link
            href="/pricing"
            className="inline-flex items-center gap-2 rounded-xl bg-purple-600 px-8 py-4 font-medium text-white transition-all hover:bg-purple-700"
          >
            <span>View Pricing</span>
            <svg
              className="h-4 w-4"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M17 8l4 4m0 0l-4 4m4-4H3"
              />
            </svg>
          </Link>
        </div>

        {/* Sponsors */}
        <Sponsors title="Thanks to our supporters for helping us build sustainable open source software." />
      </div>
    </section>
  );
};
