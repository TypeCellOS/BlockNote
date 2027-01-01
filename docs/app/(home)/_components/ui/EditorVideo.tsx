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
  const [visible, setVisible] = useState(false);
  const [pausedByUser, setPausedByUser] = useState(false);

  useEffect(() => {
    // Manually started videos can keep playing after scrolling offscreen.
    const observer = new IntersectionObserver(([entry]) => {
      setVisible(entry.isIntersecting);
    });
    observer.observe(container.current!);
    return () => observer.disconnect();
  }, []);

  const base = `/video/${clip}${resolvedTheme === "dark" ? "-dark" : ""}`;
  return (
    <div ref={container} className="relative h-full w-full">
      {resolvedTheme && (
        <Player
          key={base}
          base={base}
          autoPlay={visible && !pausedByUser}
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
  const requestedPlay = useRef(false);

  useEffect(() => {
    const element = video.current!;
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");

    function syncPlayback() {
      if (
        document.hidden ||
        !autoPlay ||
        (motion.matches && !requestedPlay.current)
      ) {
        element.pause();
        return;
      }
      playVideo(element, base);
    }

    function syncMotion() {
      requestedPlay.current = false;
      if (motion.matches) {
        element.pause();
        element.removeAttribute("src");
        element.load();
      } else {
        syncPlayback();
      }
    }
    syncPlayback();
    document.addEventListener("visibilitychange", syncPlayback);
    motion.addEventListener("change", syncMotion);
    return () => {
      document.removeEventListener("visibilitychange", syncPlayback);
      motion.removeEventListener("change", syncMotion);
    };
  }, [base, autoPlay]);

  function togglePlayback() {
    const element = video.current!;
    onPauseChange(!element.paused);
    requestedPlay.current = element.paused;
    if (element.paused) {
      playVideo(element, base);
    } else {
      element.pause();
    }
  }

  return (
    <>
      <video
        ref={video}
        poster={`${base}.webp`}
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

function playVideo(element: HTMLVideoElement, base: string) {
  if (!element.src) {
    element.src = `${base}.mp4`;
  }
  void element.play().catch((error: unknown) => {
    // Scrolling can interrupt play(), and browser settings can block autoplay.
    if (
      error instanceof DOMException &&
      (error.name === "AbortError" || error.name === "NotAllowedError")
    ) {
      return;
    }
    throw error;
  });
}
