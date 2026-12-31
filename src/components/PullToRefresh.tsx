"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { LoaderCircle } from "lucide-react";

const PULL_THRESHOLD_PX = 80;
const MAX_PULL_PX = 120;
const IGNORE_SELECTOR =
  "input, textarea, select, [contenteditable='true'], [role='dialog'], [role='menu'], [role='listbox'], [data-no-pull-refresh]";

export default function PullToRefresh({ children }: { children: ReactNode }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [pullDistance, setPullDistance] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const trackingRef = useRef(false);
  const startRef = useRef<{ x: number; y: number } | null>(null);
  const distanceRef = useRef(0);
  const refreshingRef = useRef(false);

  useEffect(() => {
    refreshingRef.current = refreshing;
  }, [refreshing]);

  useEffect(() => {
    const handleTouchStart = (event: TouchEvent) => {
      if (refreshingRef.current || event.touches.length !== 1) {
        trackingRef.current = false;
        return;
      }
      if (window.scrollY > 0) {
        trackingRef.current = false;
        return;
      }
      const target = event.target;
      if (target instanceof Element && target.closest(IGNORE_SELECTOR)) {
        trackingRef.current = false;
        return;
      }
      const touch = event.touches[0];
      startRef.current = { x: touch.clientX, y: touch.clientY };
      trackingRef.current = true;
      distanceRef.current = 0;
    };

    const handleTouchMove = (event: TouchEvent) => {
      if (!trackingRef.current || !startRef.current || event.touches.length !== 1) return;
      const touch = event.touches[0];
      const deltaY = touch.clientY - startRef.current.y;
      const deltaX = touch.clientX - startRef.current.x;
      if (Math.abs(deltaX) > Math.abs(deltaY)) {
        trackingRef.current = false;
        setPullDistance(0);
        return;
      }
      if (deltaY <= 0) {
        distanceRef.current = 0;
        setPullDistance(0);
        return;
      }
      distanceRef.current = Math.min(deltaY * 0.5, MAX_PULL_PX);
      setPullDistance(distanceRef.current);
      if (distanceRef.current > 0) event.preventDefault();
    };

    const handleTouchEnd = () => {
      if (!trackingRef.current) return;
      trackingRef.current = false;
      startRef.current = null;
      if (distanceRef.current >= PULL_THRESHOLD_PX && !refreshingRef.current) {
        setRefreshing(true);
        setPullDistance(MAX_PULL_PX);
        void (async () => {
          try {
            router.refresh();
            await queryClient.invalidateQueries();
          } finally {
            setRefreshing(false);
            setPullDistance(0);
          }
        })();
      } else {
        setPullDistance(0);
      }
      distanceRef.current = 0;
    };

    const handleTouchCancel = () => {
      trackingRef.current = false;
      startRef.current = null;
      distanceRef.current = 0;
      setPullDistance(0);
    };

    window.addEventListener("touchstart", handleTouchStart, { passive: true });
    window.addEventListener("touchmove", handleTouchMove, { passive: false });
    window.addEventListener("touchend", handleTouchEnd, { passive: true });
    window.addEventListener("touchcancel", handleTouchCancel, { passive: true });
    return () => {
      window.removeEventListener("touchstart", handleTouchStart);
      window.removeEventListener("touchmove", handleTouchMove);
      window.removeEventListener("touchend", handleTouchEnd);
      window.removeEventListener("touchcancel", handleTouchCancel);
    };
  }, [router, queryClient]);

  const indicatorVisible = pullDistance > 6 || refreshing;
  const indicatorOffset = refreshing ? 30 : Math.max(0, pullDistance * 0.55 - 18);

  return (
    <>
      {children}
      <div
        aria-hidden="true"
        style={{
          position: "fixed",
          top: 0,
          left: "50%",
          zIndex: 100,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          width: 44,
          height: 44,
          marginLeft: -22,
          borderRadius: "50%",
          background: "rgba(19, 35, 44, 0.92)",
          border: "1px solid #213743",
          color: "#94A3B8",
          opacity: indicatorVisible ? 1 : 0,
          transform: `translateY(${indicatorOffset}px)`,
          transition: refreshing ? "none" : "transform 120ms ease-out, opacity 120ms ease-out",
          pointerEvents: "none",
        }}
      >
        <LoaderCircle
          size={20}
          className={refreshing ? "animate-spin" : ""}
          style={refreshing ? undefined : { transform: `rotate(${pullDistance * 3}deg)` }}
        />
      </div>
    </>
  );
}
