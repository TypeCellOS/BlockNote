"use client";
import {
  AudioWaveform,
  ChevronRight,
  Code2,
  FileText,
  Heading,
  Image,
  List,
  ListOrdered,
  ListTodo,
  Minus,
  Pilcrow,
  Puzzle,
  Quote,
  Table,
  Video,
} from "lucide-react";
import React from "react";

const BlockCatalogItem: React.FC<{ name: string; icon: React.ReactNode }> = ({
  name,
  icon,
}) => (
  <div className="group border-fd-border bg-fd-card relative flex cursor-default flex-col items-center justify-center overflow-hidden rounded-xl border p-3 transition-all duration-300 hover:border-purple-200 hover:shadow-xl hover:shadow-purple-500/10 motion-safe:hover:-translate-y-1 dark:hover:border-purple-800">
    <div className="absolute inset-0 bg-gradient-to-br from-transparent to-purple-50/50 opacity-0 transition-opacity duration-300 group-hover:opacity-100 dark:to-purple-950/40" />
    <div className="bg-fd-secondary text-fd-muted-foreground relative mb-2 flex h-9 w-9 items-center justify-center rounded-lg transition-all duration-300 group-hover:bg-purple-100 group-hover:text-purple-600 motion-safe:group-hover:scale-110 dark:group-hover:bg-purple-900/40 dark:group-hover:text-purple-300">
      {icon}
    </div>
    <span className="text-fd-muted-foreground group-hover:text-fd-foreground relative text-xs font-medium transition-colors">
      {name}
    </span>
  </div>
);

export const BlockCatalog: React.FC = () => {
  return (
    <section className="from-fd-secondary via-fd-background relative overflow-hidden bg-gradient-to-b to-purple-50/30 py-32 dark:to-purple-950/40">
      {/* Subtle decorative elements */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        <div className="absolute -top-20 -right-20 h-96 w-96 rounded-full bg-purple-100/40 blur-3xl dark:bg-purple-950/40" />
        <div className="absolute -bottom-20 -left-20 h-96 w-96 rounded-full bg-amber-100/40 blur-3xl dark:bg-amber-950/40" />
        <div className="absolute top-1/2 left-1/2 h-[500px] w-[500px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-gradient-to-br from-purple-50/50 to-blue-50/50 blur-3xl dark:from-purple-950/40 dark:to-blue-950/40" />
      </div>

      <div className="relative mx-auto max-w-7xl px-6">
        <div className="mb-20 text-center">
          <div className="bg-fd-card/50 mx-auto mb-6 flex h-16 w-16 items-center justify-center rounded-2xl border border-purple-100 text-3xl shadow-sm backdrop-blur-sm dark:border-purple-800">
            🧩
          </div>
          <h2 className="text-fd-foreground mb-6 font-serif text-4xl md:text-6xl">
            Build anything, block by block.
          </h2>
          <p className="mx-auto max-w-2xl text-xl leading-relaxed font-light text-stone-600 dark:text-stone-300">
            Every BlockNote document is a collection of blocks—headings, lists,
            images, and more. Use the built-in blocks, customize them to fit
            your needs, or create entirely new ones.
          </p>
        </div>

        <div className="grid grid-cols-2 gap-3 md:grid-cols-4 lg:grid-cols-6">
          <BlockCatalogItem
            name="Paragraph"
            icon={<Pilcrow className="h-4 w-4" />}
          />
          <BlockCatalogItem
            name="Headings"
            icon={<Heading className="h-4 w-4" />}
          />
          <BlockCatalogItem name="List" icon={<List className="h-4 w-4" />} />
          <BlockCatalogItem
            name="Ordered List"
            icon={<ListOrdered className="h-4 w-4" />}
          />
          <BlockCatalogItem
            name="Checklist"
            icon={<ListTodo className="h-4 w-4" />}
          />
          <BlockCatalogItem
            name="Toggle List"
            icon={<ChevronRight className="h-4 w-4" />}
          />
          <BlockCatalogItem name="Code" icon={<Code2 className="h-4 w-4" />} />
          <BlockCatalogItem name="Quote" icon={<Quote className="h-4 w-4" />} />
          <BlockCatalogItem
            name="Divider"
            icon={<Minus className="h-4 w-4" />}
          />
          <BlockCatalogItem name="Table" icon={<Table className="h-4 w-4" />} />
          <BlockCatalogItem name="Image" icon={<Image className="h-4 w-4" />} />
          <BlockCatalogItem name="Video" icon={<Video className="h-4 w-4" />} />
          <BlockCatalogItem
            name="Audio"
            icon={<AudioWaveform className="h-4 w-4" />}
          />
          <BlockCatalogItem
            name="File"
            icon={<FileText className="h-4 w-4" />}
          />
          <BlockCatalogItem
            name="Your Own"
            icon={<Puzzle className="h-4 w-4" />}
          />
        </div>
      </div>
    </section>
  );
};
