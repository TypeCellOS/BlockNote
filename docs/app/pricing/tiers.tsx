"use client";
import { authClient, useSession } from "@/lib/auth-client";
import { cn } from "@/lib/fumadocs/cn";
import * as Sentry from "@sentry/nextjs";
import { track } from "@vercel/analytics";
import { CheckIcon } from "lucide-react";
import React, { useState } from "react";

type Frequency = "month" | "year";

export type Tier = {
  id: string;
  mostPopular?: boolean;
  theme?: "green" | "purple" | "default";
  badge?: string;
  icon?: string;
  title: string;
  tagline?: string;
  description: React.ReactNode;
  price: Record<Frequency, number> | string;
  features: React.ReactNode[];
  href?: string;
  cta?: "get-started" | "buy" | "contact";
};

const BUSINESS_PLAN_TYPES = new Set(["business", "business-yearly"]);

function isBusinessPlan(planType: string) {
  return BUSINESS_PLAN_TYPES.has(planType);
}

function TierCTAButton({
  tier,
  frequency,
}: {
  tier: Tier;
  frequency: Frequency;
}) {
  const { data: session } = useSession();
  const [isLoading, setIsLoading] = useState(false);
  let text =
    tier.cta === "get-started"
      ? "Get Started"
      : tier.cta === "buy"
        ? "Buy now"
        : tier.cta === "contact"
          ? "Contact us"
          : "Sign up";

  if (session && tier.cta === "buy") {
    if (session.planType === "free") {
      text = "Buy now";
    } else {
      const isCurrentPlan =
        tier.id === "business"
          ? isBusinessPlan(session.planType ?? "")
          : session.planType === tier.id;
      text = isCurrentPlan ? "Manage subscription" : "Update subscription";
    }
  }

  // Theme-based button styles
  const isGreen = tier.theme === "green";
  const isPurple = tier.mostPopular; // Keep purple for most popular

  const buttonClasses = cn(
    "group inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl py-3.5 text-center text-sm font-semibold transition-all shadow-sm",
    isPurple &&
      "bg-gradient-to-r from-purple-600 to-indigo-600 text-white shadow-purple-500/25 hover:shadow-xl hover:shadow-purple-500/30",
    isGreen &&
      "bg-fd-card border-2 border-green-200 dark:border-green-800 text-green-700 dark:text-green-300 hover:border-green-300 dark:hover:border-green-600 hover:shadow-md hover:shadow-green-500/10",
    !isPurple &&
      !isGreen &&
      "bg-fd-card border border-fd-border text-fd-foreground hover:border-purple-300 dark:hover:border-purple-600 hover:text-purple-600 dark:hover:text-purple-300",
    isLoading && "pointer-events-none opacity-70",
  );

  return (
    <a
      onClick={async (e) => {
        if (tier.cta !== "buy") {
          return;
        }

        // Prevent repeat clicks from opening duplicate checkout sessions while
        // the request is in flight.
        if (isLoading) {
          e.preventDefault();
          e.stopPropagation();
          return;
        }

        track("Signup", { tier: tier.id });
        if (!session || session.planType === "free") {
          // Pay-first: logged-out buyers go straight to checkout (no sign-up
          // wall). They're reconciled to an account by email in the webhook and
          // emailed a sign-in link (see lib/auth.ts).
          Sentry.captureEvent({
            message: "click-pricing-buy-now",
            level: "info",
            extra: { tier: tier.id },
          });
          track("click-pricing-buy-now", { tier: tier.id });
          e.preventDefault();
          e.stopPropagation();
          const checkoutSlug =
            frequency === "year" && tier.id === "business"
              ? "business-yearly"
              : tier.id;
          setIsLoading(true);
          try {
            const ret = await authClient.checkout({ slug: checkoutSlug });
            if (ret?.error) {
              throw new Error(JSON.stringify(ret.error));
            }
          } catch (err) {
            Sentry.captureException(err);
            setIsLoading(false);
          }
        } else {
          const isCurrentPlan =
            tier.id === "business"
              ? isBusinessPlan(session.planType ?? "")
              : session.planType === tier.id;
          if (isCurrentPlan) {
            Sentry.captureEvent({
              message: "click-pricing-manage-subscription",
              level: "info",
              extra: { tier: tier.id },
            });
            track("click-pricing-manage-subscription", { tier: tier.id });
          } else {
            Sentry.captureEvent({
              message: "click-pricing-update-subscription",
              level: "info",
              extra: { tier: tier.id },
            });
            track("click-pricing-update-subscription", { tier: tier.id });
          }
          e.preventDefault();
          e.stopPropagation();
          setIsLoading(true);
          try {
            await authClient.customer.portal();
          } catch (err) {
            Sentry.captureException(err);
            setIsLoading(false);
          }
        }
      }}
      href={tier.href ?? undefined}
      aria-describedby={tier.id}
      aria-disabled={isLoading}
      className={buttonClasses}
    >
      {text}
      <span
        className={cn(
          "transition-transform group-hover:translate-x-0.5",
          tier.mostPopular ? "text-white/80" : "text-fd-muted-foreground",
        )}
      >
        →
      </span>
    </a>
  );
}

function TierFeature({ feature }: { feature: React.ReactNode }) {
  const isSubFeature =
    typeof feature === "object" &&
    feature !== null &&
    "props" in feature &&
    (feature as { props?: { className?: string } }).props?.className?.includes(
      "ml-4",
    );

  return (
    <li
      className={cn(
        "flex items-start gap-3 text-sm",
        isSubFeature
          ? "text-fd-muted-foreground"
          : "text-stone-600 dark:text-stone-300",
      )}
    >
      {!isSubFeature && (
        <div className="flex h-5 items-center">
          <CheckIcon className="h-4 w-4 flex-shrink-0 text-green-500" />
        </div>
      )}
      <span className={isSubFeature ? "ml-7" : ""}>{feature}</span>
    </li>
  );
}

export function Tiers({
  tiers,
  frequency,
}: {
  tiers: Tier[];
  frequency: Frequency;
}) {
  return (
    <div className="grid w-full max-w-7xl gap-6 md:grid-cols-3">
      {tiers.map((tier) => {
        const isGreen = tier.theme === "green";
        const isPurple = tier.mostPopular;

        return (
          <div
            key={tier.id}
            className={cn(
              "relative flex flex-col rounded-2xl border p-6 transition-all duration-300",
              isPurple
                ? "border-purple-200 dark:border-purple-800 bg-gradient-to-br from-fd-background via-purple-50/30 dark:via-purple-950/40 to-indigo-50/20 dark:to-indigo-950/40 shadow-xl shadow-purple-500/10 md:z-10 md:scale-105"
                : isGreen
                  ? "border-green-200 dark:border-green-800 bg-gradient-to-br from-fd-background via-green-50/30 dark:via-green-950/40 to-emerald-50/20 dark:to-emerald-950/40 hover:shadow-lg hover:shadow-green-500/5"
                  : "border-fd-border bg-fd-card hover:border-purple-100 dark:hover:border-purple-800 hover:shadow-lg hover:shadow-purple-500/5",
            )}
          >
            {/* Popular badge */}
            {tier.mostPopular && (
              <div className="absolute -top-3 left-1/2 -translate-x-1/2">
                <span className="rounded-full bg-gradient-to-r from-purple-600 to-indigo-600 px-4 py-1 text-[10px] font-bold tracking-wider text-white uppercase shadow-sm">
                  {tier.badge ?? "Most Popular"}
                </span>
              </div>
            )}

            {/* Header */}
            <div className="mb-6">
              {tier.icon && <div className="mb-3 text-3xl">{tier.icon}</div>}
              <h3 className="text-fd-foreground font-serif text-2xl">
                {tier.title}
              </h3>
              {tier.tagline && (
                <p className="mt-1 text-xs font-medium tracking-wide text-purple-600 uppercase dark:text-purple-300">
                  {tier.tagline}
                </p>
              )}
            </div>

            {/* Price */}
            <div className="mb-4">
              {typeof tier.price === "string" ? (
                <span className="text-fd-foreground text-3xl font-bold">
                  {tier.price}
                </span>
              ) : frequency === "year" ? (
                <div>
                  <div className="flex items-baseline gap-2">
                    <span className="text-fd-foreground text-4xl font-bold">
                      ${Math.round(tier.price.year / 12)}
                    </span>
                    <span className="text-fd-muted-foreground text-sm font-medium">
                      /month
                    </span>
                  </div>
                  <div className="mt-1.5 flex items-center gap-2">
                    <span className="text-fd-muted-foreground text-sm line-through decoration-stone-400">
                      ${tier.price.month}/mo
                    </span>
                    <span className="rounded-md bg-green-100 px-1.5 py-0.5 text-xs font-semibold text-green-700 dark:bg-green-900/40 dark:text-green-300">
                      now -50%
                    </span>
                  </div>
                  <p className="text-fd-muted-foreground mt-1 text-xs">
                    ${tier.price.year.toLocaleString()} billed yearly
                  </p>
                </div>
              ) : (
                <div className="flex items-baseline gap-1">
                  <span className="text-fd-foreground text-4xl font-bold">
                    ${tier.price[frequency]}
                  </span>
                  <span className="text-fd-muted-foreground text-sm font-medium">
                    /{frequency}
                  </span>
                </div>
              )}
            </div>

            {/* Description */}
            <p className="text-fd-muted-foreground mb-6 min-h-[48px] text-sm leading-relaxed">
              {tier.description}
            </p>

            {/* CTA */}
            <div className="mb-6">
              <TierCTAButton tier={tier} frequency={frequency} />
            </div>

            {/* Features */}
            <ul className="flex-1 space-y-3">
              {tier.features.map((feature, index) => (
                <TierFeature key={index} feature={feature} />
              ))}
            </ul>
          </div>
        );
      })}
    </div>
  );
}
