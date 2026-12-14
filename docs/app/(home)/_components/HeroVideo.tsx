"use client";
import Link from "next/link";
import React from "react";
import { EditorVideo } from "./ui/EditorVideo";

export const HeroVideo: React.FC = () => {
  return (
    <>
      <style>{`
        .HeroVideo_link {
          transition: transform 500ms;
        }
        .HeroVideo_link:hover {
          transform: scale(1.02);
        }
        @media (min-width: 1024px) {
          .HeroVideo_container {
            perspective: 1000px;
          }
          .HeroVideo_link {
            transform: rotateY(-10deg) rotateX(2deg);
            transform-style: preserve-3d;
          }
          .HeroVideo_link:hover {
            transform: rotateY(-10deg) rotateX(2deg) scale(1.02);
          }
        }
      `}</style>
      <div className="HeroVideo_container relative aspect-[4/3] w-full">
        {/* Editor Preview */}
        <div className="HeroVideo_link h-full w-full">
          <div className="border-fd-border relative h-full w-full overflow-hidden rounded-xl border shadow-2xl shadow-purple-200/50 hover:shadow-purple-300/50 dark:shadow-purple-950/40 dark:hover:shadow-purple-900/50">
            <Link
              href="/demo"
              aria-label="View editor demo"
              className="absolute inset-0 z-10 rounded-xl focus-visible:-outline-offset-4"
            />
            <div className="bg-fd-card flex h-full flex-col">
              {/* Browser Chrome */}
              <div
                aria-hidden="true"
                className="border-fd-border bg-fd-card/50 flex items-center gap-4 border-b px-4 py-3 backdrop-blur-md"
              >
                <div className="flex gap-1.5">
                  <div className="h-2.5 w-2.5 rounded-full bg-red-400/80" />
                  <div className="h-2.5 w-2.5 rounded-full bg-amber-400/80" />
                  <div className="h-2.5 w-2.5 rounded-full bg-green-400/80" />
                </div>
                <div className="bg-fd-muted/50 text-fd-muted-foreground flex flex-1 items-center justify-center rounded-md py-1 text-[10px] font-medium">
                  yourproduct.org
                </div>
                <div className="w-10" />
              </div>
              {/* Video Content */}
              <div className="relative min-h-0 flex-1 bg-white bg-[url('/video/blocknote-explainer.webp')] bg-contain bg-center bg-no-repeat dark:bg-[#1f1f1f] dark:bg-[url('/video/blocknote-explainer-dark.webp')]">
                <EditorVideo clip="blocknote-explainer" />
              </div>
            </div>
          </div>
        </div>
      </div>
    </>
  );
};
