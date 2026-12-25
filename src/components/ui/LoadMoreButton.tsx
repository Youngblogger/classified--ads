'use client';

import { useEffect, useRef } from 'react';

interface LoadMoreButtonProps {
  onClick: () => void;
  loading: boolean;
  hasMore: boolean;
}

function DancingBalls() {
  const colors = ['#3DB83A', '#00B53F', '#7ED957']; // mixed to match the iList logo greens

  return (
    <div className="flex items-center justify-center gap-1.5 h-6" aria-label="Loading more" role="status">
      {colors.map((color, i) => (
        <span
          key={i}
          className="w-2.5 h-2.5 rounded-full animate-bounce shadow-[0_0_0_2px_rgba(61,184,58,0.10)]"
          style={{
            backgroundColor: color,
            animationDelay: `${i * 0.15}s`,
            animationDuration: '0.6s',
          }}
        />
      ))}
    </div>
  );
}

export default function LoadMoreButton({ onClick, loading, hasMore }: LoadMoreButtonProps) {
  const sentinelRef = useRef<HTMLDivElement | null>(null);
  const loadingRef = useRef(false);
  const onClickRef = useRef(onClick);

  useEffect(() => {
    onClickRef.current = onClick;
  }, [onClick]);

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
      {loading ? <DancingBalls /> : <span className="sr-only">Scroll to load more ads</span>}
    </div>
  );
}