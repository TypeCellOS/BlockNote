import { FAQ } from "@/app/pricing/faq";
import { Tier } from "@/app/pricing/tiers";
import { InfiniteSlider } from "@/components/InfiniteSlider";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { getFullMetadata } from "@/lib/getFullMetadata";
import Link from "next/link";
import { PricingTiers } from "./PricingTiers";

export const metadata = getFullMetadata({
  title: "Pricing",
  path: "/pricing",
});

const sponsors = [
  // { name: "Semrush", logo: "/img/sponsors/semrush.light.png" },
  // { name: "NLnet", logo: "/img/sponsors/nlnetLight.svg" },
  {
    name: "DINUM",
    logo: "/img/sponsors/dinumLight.svg",
    darkLogo: "/img/sponsors/dinumDark.svg",
  },
  { name: "ZenDiS", logo: "/img/sponsors/zendis.svg" },
  {
    name: "OpenProject",
    logo: "/img/sponsors/openproject.svg",
    className: "dark:hue-rotate-180 dark:invert",
  },
  {
    name: "Poggio",
    logo: "/img/sponsors/poggioLight.svg",
    darkLogo: "/img/sponsors/poggioDark.svg",
  },
  {
    name: "Capitol",
    logo: "/img/sponsors/capitolLight.svg",
    darkLogo: "/img/sponsors/capitolDark.svg",
  },
  {
    name: "Twenty",
    logo: "/img/sponsors/twentyLight.png",
    darkLogo: "/img/sponsors/twentyDark.png",
  },
  {
    name: "Deep Origin",
    logo: "/img/sponsors/deepOrigin.svg",
    className: "dark:hue-rotate-180 dark:invert",
  },
  // { name: "Krisp", logo: "/img/sponsors/krisp.svg" },
];

const tiers: Tier[] = [
  {
    id: "free",
    title: "Community",
    icon: "💚",
    tagline: "Get Started",
    description: (
      <>
        Everything you need to get started.{" "}
        <TooltipProvider>
          <Tooltip>
            <TooltipTrigger
              delay={100}
              className="cursor-default font-medium underline decoration-stone-400 decoration-dotted decoration-1 underline-offset-4"
            >
              Liberally licensed
            </TooltipTrigger>
            <TooltipContent className="max-w-[280px] p-3 leading-normal">
              BlockNote is MPL-licensed. This is close to MIT and free for any
              use. The key difference is a &quot;share-alike&quot; requirement:
              if you modify BlockNote&apos;s internal files, you must share
              those specific changes.
            </TooltipContent>
          </Tooltip>
        </TooltipProvider>{" "}
        and free for any project.
      </>
    ),
    price: "Free",
    features: [
      "All blocks & UI components",

      "Drag-and-drop editing",
      "Slash commands & menus",
      "Real-time collaboration",
      "Comments",
      <span key="xl" className="text-fd-muted-foreground">
        XL Packages free for OSS under GPL-3.0
      </span>,
    ],
    cta: "get-started",
    href: "/docs",
  },
  {
    id: "business",
    title: "Business",
    icon: "⚡",
    tagline: "Go premium",
    mostPopular: true,
    badge: "Recommended",
    description: (
      <>
        <TooltipProvider>
          <Tooltip>
            <TooltipTrigger
              delay={100}
              className="cursor-default font-medium underline decoration-stone-400 decoration-dotted decoration-1 underline-offset-4"
            >
              Commercial license
            </TooltipTrigger>
            <TooltipContent className="max-w-[280px] p-3 leading-normal">
              A commercial license is required to use the XL packages in
              closed-source applications. See{" "}
              <Link
                href="/legal/blocknote-xl-commercial-license"
                className="text-purple-600 hover:underline dark:text-purple-300"
              >
                full license terms
              </Link>{" "}
              for details.
            </TooltipContent>
          </Tooltip>
        </TooltipProvider>{" "}
        for access to advanced features and technical support.
      </>
    ),
    price: { month: 390, year: 2340 },
    features: [
      <span key="commercial" className="text-fd-foreground font-semibold">
        Commercial license for XL packages:
      </span>,
      <span key="ai" className="text-fd-muted-foreground ml-4">
        • AI integration
      </span>,
      <span key="layouts" className="text-fd-muted-foreground ml-4">
        • Multi-column layouts
      </span>,
      <span key="export" className="text-fd-muted-foreground ml-4">
        • Export to PDF, Docx, ODT, Email
      </span>,
      "Logo on website and repositories",
      <span key="sla">
        Standard Support (
        <Link
          href="/legal/service-level-agreement"
          className="text-purple-600 hover:underline dark:text-purple-300"
        >
          see SLA
        </Link>
        )
      </span>,
    ],
    cta: "buy",
  },
  {
    id: "enterprise",
    title: "Enterprise",
    icon: "🏢",
    tagline: "Sustainable partnerships",
    description: "Custom licensing, dedicated support, and design partnership.",
    price: "Custom",
    features: [
      <span
        key="stack"
        className="font-semibold text-purple-600 dark:text-purple-300"
      >
        Everything in Business, plus:
      </span>,
      "Custom BlockNote feature development",
      "Private Slack channel with maintainers",
      "Onboarding and integration guidance",
      <span key="sla">
        Priority Support (
        <Link
          href="/legal/service-level-agreement"
          className="text-purple-600 hover:underline dark:text-purple-300"
        >
          see SLA
        </Link>
        )
      </span>,
    ],
    href: "mailto:team@blocknotejs.org",
    cta: "contact",
  },
];

export default function Pricing() {
  return (
    <div className="from-fd-background via-fd-secondary/50 to-fd-background text-fd-foreground bg-gradient-to-b">
      <div className="mx-auto flex max-w-7xl flex-col items-center px-6 py-24 lg:px-8">
        {/* Header */}
        <div className="mb-12 text-center">
          <p className="mb-4 text-xs font-bold tracking-widest text-purple-600 uppercase dark:text-purple-300">
            Pricing
          </p>
          <h1 className="text-fd-foreground mb-6 font-serif text-5xl md:text-7xl">
            100% Open Source.
            <br />
            <span className="bg-gradient-to-r from-purple-600 to-indigo-600 bg-clip-text text-transparent dark:from-purple-400 dark:to-indigo-400">
              Fair Pricing.
            </span>
          </h1>
          <p className="text-fd-muted-foreground mx-auto max-w-2xl text-xl">
            The majority of BlockNote is liberally licensed and free to use for
            any purpose. The dual-licensed XL features (like AI) are free for
            open source projects, but require a commercial license for
            closed-source applications.
          </p>
        </div>

        {/* Pricing Tiers with Toggle */}
        <PricingTiers tiers={tiers} />

        {/* Social proof */}
        <div className="border-fd-border mt-24 w-full border-t pt-16">
          <p className="text-fd-muted-foreground mb-8 text-center text-sm font-medium">
            Trusted by teams building the future of collaboration
          </p>
          <InfiniteSlider gap={48} speed={30} speedOnHover={15}>
            {sponsors.map((sponsor) => (
              <div
                key={sponsor.name}
                className="flex h-12 items-center justify-center px-4 opacity-75 grayscale transition-all hover:opacity-100 hover:grayscale-0 dark:opacity-90 dark:hover:opacity-100"
              >
                <img
                  src={sponsor.logo}
                  alt={sponsor.name}
                  className={`h-8 max-w-[120px] object-contain ${sponsor.darkLogo ? "dark:hidden" : (sponsor.className ?? "")}`}
                />
                {sponsor.darkLogo && (
                  <img
                    src={sponsor.darkLogo}
                    alt={sponsor.name}
                    className="hidden h-8 max-w-[120px] object-contain dark:block"
                  />
                )}
              </div>
            ))}
          </InfiniteSlider>
        </div>

        {/* Startup Discounts */}
        <div className="to-fd-background mt-24 w-full max-w-4xl rounded-3xl border border-purple-100 bg-gradient-to-br from-purple-50 p-8 text-center sm:p-12 dark:border-purple-800 dark:from-purple-900/40">
          <h2 className="text-fd-foreground mb-4 text-2xl font-bold sm:text-3xl">
            Discounts for Startups
          </h2>
          <p className="mx-auto mb-8 max-w-2xl text-lg text-stone-600 dark:text-stone-300">
            Building the next big thing? We love supporting early-stage
            companies. If you&apos;re a seed-stage startup or non-profit, get in
            touch for special pricing on our Business plan.
          </p>
          <a
            href="mailto:team@blocknotejs.org?subject=Startup%20Discount%20Inquiry"
            className="inline-flex items-center rounded-full bg-purple-600 px-6 py-3 text-sm font-semibold text-white shadow-sm hover:bg-purple-500 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-purple-600"
          >
            Apply for Startup Program
          </a>
        </div>

        {/* FAQ */}
        <FAQ />
      </div>
    </div>
  );
}
