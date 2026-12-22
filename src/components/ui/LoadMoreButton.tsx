'use client';

import { useEffect, useRef } from 'react';
import { ChevronDown } from 'lucide-react';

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
  const btnRef = useRef<HTMLDivElement>(null);
  const triggeredRef = useRef(false);

  // Auto-trigger when button scrolls into view (like Jiji.ng)
  useEffect(() => {
    const el = btnRef.current;
    if (!el || !hasMore || loading || triggeredRef.current) return;

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting && hasMore && !loading && !triggeredRef.current) {
          triggeredRef.current = true;
          onClick();
        }
      },
      { rootMargin: '300px', threshold: 0 }
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, [hasMore, loading, onClick]);

  // Reset trigger when loading finishes
  useEffect(() => {
    if (!loading) {
      const timer = setTimeout(() => { triggeredRef.current = false; }, 1000);
      return () => clearTimeout(timer);
    }
  }, [loading]);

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
    <div ref={btnRef} className="flex justify-center py-8 animate-fade-in">
      <button
        onClick={onClick}
        disabled={loading}
        className="
          group relative inline-flex items-center justify-center gap-2
          min-w-[190px] h-[48px] px-10
          bg-white
          text-[#1f8f3a] font-semibold text-[15px]
          rounded-full
          border border-transparent
          [background:linear-gradient(#fff,#fff)_padding-box,linear-gradient(90deg,#3DB83A_0%,#00B53F_50%,#7ED957_100%)_border-box]
          shadow-[0_2px_10px_rgba(61,184,58,0.10)]
          hover:shadow-[0_6px_18px_rgba(61,184,58,0.18)] hover:-translate-y-[1px]
          active:translate-y-0 active:scale-[0.98]
          disabled:hover:translate-y-0 disabled:hover:shadow-[0_2px_10px_rgba(61,184,58,0.10)] disabled:cursor-default
          transition-all duration-200 ease-out
          cursor-pointer
        "
        aria-busy={loading}
      >
        {loading ? (
          <DancingBalls />
        ) : (
          <>
            <span className="tracking-[0.01em]">Show more</span>
            <ChevronDown className="w-4 h-4 text-[#3DB83A] group-hover:translate-y-0.5 transition-transform duration-200" />
          </>
        )}
      </button>
    </div>
  );
}
