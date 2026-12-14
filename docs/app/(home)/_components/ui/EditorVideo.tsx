"use client";

import { Pause, Play } from "lucide-react";
import { useTheme } from "next-themes";
import { useEffect, useRef, useState } from "react";

export type EditorClip =
  | "blocknote-explainer"
  | "batteries-included"
  | "ai-select"
  | "dragdrop";

export function EditorVideo({ clip }: { clip: EditorClip }) {
  const { resolvedTheme } = useTheme();
  const container = useRef<HTMLDivElement>(null);
  const [nearby, setNearby] = useState(false);
  const [pausedByUser, setPausedByUser] = useState(false);

  useEffect(() => {
    if (clip === "blocknote-explainer" || !window.IntersectionObserver) {
      setNearby(true);
      return;
    }
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setNearby(true);
          observer.disconnect();
        }
      },
      { rootMargin: "300px" },
    );
    observer.observe(container.current!);
    return () => observer.disconnect();
  }, [clip]);

  const base = `/video/${clip}${resolvedTheme === "dark" ? "-dark" : ""}`;
  return (
    <div ref={container} className="relative h-full w-full">
      {nearby && resolvedTheme && (
        <Player
          key={base}
          base={base}
          autoPlay={!pausedByUser}
          onPauseChange={setPausedByUser}
        />
      )}
    </div>
  );
}

function Player({
  base,
  autoPlay,
  onPauseChange,
}: {
  base: string;
  autoPlay: boolean;
  onPauseChange: (paused: boolean) => void;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    const element = video.current!;
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    function syncMotion() {
      if (motion.matches) {
        element.pause();
        element.removeAttribute("src");
        element.load();
      } else if (element.autoplay) {
        element.src = `${base}.mp4`;
      }
    }
    syncMotion();
    motion.addEventListener("change", syncMotion);
    return () => motion.removeEventListener("change", syncMotion);
  }, [base]);

  function togglePlayback() {
    const element = video.current!;
    onPauseChange(!element.paused);
    if (element.paused) {
      if (!element.src) element.src = `${base}.mp4`;
      void element.play().catch((error: unknown) => {
        // A quick pause or a source change can interrupt a pending play().
        if (error instanceof DOMException && error.name === "AbortError")
          return;
        throw error;
      });
    } else {
      element.pause();
    }
  }

  return (
    <>
      <video
        ref={video}
        poster={`${base}.webp`}
        autoPlay={autoPlay}
        loop
        muted
        playsInline
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEmptied={() => setPlaying(false)}
        className="h-full w-full object-contain"
      />
      <button
        type="button"
        aria-label={playing ? "Pause editor video" : "Play editor video"}
        onClick={togglePlayback}
        className="absolute right-2 bottom-2 z-20 grid size-8 cursor-pointer place-items-center rounded-full bg-black/60 text-white hover:bg-black/80 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-500"
      >
        {playing ? <Pause size={16} /> : <Play size={16} />}
      </button>
    </>
  );
}
