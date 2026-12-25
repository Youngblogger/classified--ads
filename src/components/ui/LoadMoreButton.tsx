'use client';

import { useEffect, useRef, useState } from 'react';

interface LoadMoreButtonProps {
  onClick: () => void;
  loading: boolean;
  hasMore: boolean;
}

const MIN_LOADER_VISIBLE_MS = 600;

function DancingBalls() {
  const colors = ['#3DB83A', '#00B53F', '#7ED957'];

  return (
    <div className="flex h-10 items-center justify-center gap-1.5" role="status" aria-label="Loading more ads">
      {colors.map((color, i) => (
        <span
          key={i}
          className="h-2.5 w-2.5 rounded-full jiji-bouncing-ball"
          style={{ backgroundColor: color, animationDelay: `${i * 0.2}s` }}
        />
      ))}
    </div>
  );
}

export default function LoadMoreButton({ onClick, loading, hasMore }: LoadMoreButtonProps) {
  const sentinelRef = useRef<HTMLDivElement | null>(null);
  const loadingRef = useRef(false);
  const onClickRef = useRef(onClick);
  const [showBalls, setShowBalls] = useState(false);
  const hideTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    onClickRef.current = onClick;
  }, [onClick]);

  useEffect(() => {
    if (loading) {
      setShowBalls(true);
      if (hideTimer.current) {
        clearTimeout(hideTimer.current);
        hideTimer.current = null;
      }
      return;
    }

    if (!showBalls) return;

    if (hideTimer.current) clearTimeout(hideTimer.current);
    hideTimer.current = setTimeout(() => {
      hideTimer.current = null;
      setShowBalls(false);
    }, MIN_LOADER_VISIBLE_MS);

    return () => {
      if (hideTimer.current) clearTimeout(hideTimer.current);
    };
  }, [loading, showBalls]);

  // Auto-load when the sentinel enters the viewport (with preload margin).
  useEffect(() => {
    const el = sentinelRef.current;
    if (!el || !hasMore) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting && hasMore && !loadingRef.current) {
          loadingRef.current = true;
          onClickRef.current();
        }
      },
      { rootMargin: '300px', threshold: 0 }
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, [hasMore]);

  // Keep loading while the sentinel stays in view after a page finishes.
  useEffect(() => {
    if (loading) {
      loadingRef.current = true;
      return;
    }
    if (!loadingRef.current) return;

    loadingRef.current = false;
    if (!hasMore) return;

    requestAnimationFrame(() => {
      const el = sentinelRef.current;
      if (el && el.getBoundingClientRect().top < window.innerHeight + 300 && !loadingRef.current) {
        loadingRef.current = true;
        onClickRef.current();
      }
    });
  }, [loading, hasMore]);

  if (!hasMore) {
    return (
      <div className="flex justify-center py-8 animate-fade-in">
        <div className="flex items-center gap-3 text-gray-400 text-sm">
          <span className="w-10 h-px bg-gray-200" />
          <span>You&apos;ve reached the end</span>
          <span className="w-10 h-px bg-gray-200" />
        </div>
      </div>
    );
  }

  return (
    <div ref={sentinelRef} className="flex min-h-20 items-center justify-center py-8 animate-fade-in">
      {loading || showBalls ? <DancingBalls /> : <span className="sr-only">Scroll to load more ads</span>}
    </div>
  );
}