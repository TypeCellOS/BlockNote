import React from "react";

interface FeatureTab {
  id: string;
  icon: React.ReactNode;
  label: string;
  description: string;
}

interface FeatureSectionProps {
  title: string;
  description: string;
  tabs: FeatureTab[];
  activeTabId: string;
  onTabChange: (id: string) => void;
  // The content to display on the right side (Visual or Code)
  children: React.ReactNode;
  // Optional: Swap order for visual variety (Left/Right)
  reverse?: boolean;
}

export const FeatureSection: React.FC<FeatureSectionProps> = ({
  title,
  description,
  tabs,
  activeTabId,
  onTabChange,
  children,
  reverse = false,
}) => {
  return (
    <div
      className={`flex flex-col items-start gap-12 lg:flex-row ${
        reverse ? "lg:flex-row-reverse" : ""
      }`}
    >
      {/* Left Text & Tabs */}
      <div className="flex-1">
        <h2 className="text-fd-foreground mb-6 font-serif text-3xl md:text-4xl">
          {title}
        </h2>
        <p className="text-fd-muted-foreground mb-8 text-lg leading-relaxed">
          {description}
        </p>

        <div className="space-y-4">
          {tabs.map((tab) => {
            const isActive = activeTabId === tab.id;
            // Dynamic styles based on active state could be passed or handled here
            // For simplicity, we'll use a generic active style or specific color logic if needed.
            // But CodePlayground had specific colors (purple, amber, blue).
            // Let's rely on the parent or use a generic active style here for now,
            // or we can add a 'color' prop to FeatureTab if we want distinct colors per tab.

            return (
              <button
                key={tab.id}
                onClick={() => onTabChange(tab.id)}
                className={`flex w-full cursor-pointer items-center gap-4 rounded-xl border p-4 text-left transition-all duration-300 ${
                  isActive
                    ? "border-fd-border bg-fd-secondary shadow-sm"
                    : "bg-fd-card hover:bg-fd-secondary border-transparent"
                }`}
              >
                <div
                  className={`flex h-10 w-10 items-center justify-center rounded-lg text-xl ${
                    isActive
                      ? "bg-fd-card text-fd-foreground shadow-sm"
                      : "bg-fd-muted text-fd-muted-foreground"
                  }`}
                >
                  {tab.icon}
                </div>
                <div>
                  <div
                    className={`font-bold ${
                      isActive
                        ? "text-fd-foreground"
                        : "text-fd-muted-foreground"
                    }`}
                  >
                    {tab.label}
                  </div>
                  <div className="text-fd-muted-foreground text-xs">
                    {tab.description}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Right Visual */}
      <div className="perspective-1000 group relative w-full flex-1 lg:pt-16">
        <div className="border-fd-border bg-fd-card relative transform overflow-hidden rounded-xl border shadow-2xl transition-transform duration-500 motion-safe:group-hover:rotate-y-2">
          {children}
        </div>
      </div>
    </div>
  );
};
