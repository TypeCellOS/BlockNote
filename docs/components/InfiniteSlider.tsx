"use client";
import { useEffect, useRef } from "react";
import useMeasure from "react-use-measure";
import styles from "./InfiniteSlider.module.css";

export type InfiniteSliderProps = {
  children: React.ReactNode;
  gap?: number;
  speed?: number;
  speedOnHover?: number;
  direction?: "horizontal" | "vertical";
  reverse?: boolean;
  className?: string;
};

export function InfiniteSlider({
  children,
  gap = 16,
  speed = 100,
  speedOnHover,
  direction = "horizontal",
  reverse = false,
  className,
}: InfiniteSliderProps) {
  const viewport = useRef<HTMLDivElement>(null);
  const [measure, { width, height }] = useMeasure();
  const horizontal = direction === "horizontal";
  const size = horizontal ? width : height;

  useEffect(() => {
    const container = viewport.current;
    if (!container) {
      return;
    }

    const observer = new IntersectionObserver(([entry]) => {
      container.toggleAttribute("data-visible", entry.isIntersecting);
    });
    observer.observe(container);

    return () => observer.disconnect();
  }, []);

  function setSpeed(value: number) {
    // Changing animation-duration on hover would jump to a different position.
    viewport.current?.firstElementChild
      ?.getAnimations()[0]
      ?.updatePlaybackRate(value / speed);
  }

  return (
    <div
      ref={viewport}
      className={`overflow-hidden motion-reduce:overflow-auto ${className || ""}`}
      onMouseEnter={() => setSpeed(speedOnHover ?? speed)}
      onMouseLeave={() => setSpeed(speed)}
    >
      <div
        ref={measure}
        className={`flex w-max ${styles.track} ${styles[direction]}`}
        style={{
          gap,
          // Complete the last gap so each copy spans exactly half the track.
          [horizontal ? "paddingRight" : "paddingBottom"]: gap,
          animationDuration: `${size / (2 * speed)}s`,
          animationDirection: reverse ? "reverse" : "normal",
        }}
      >
        {children}
        {children}
      </div>
    </div>
  );
}
