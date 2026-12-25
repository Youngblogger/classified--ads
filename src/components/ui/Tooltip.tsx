'use client';

import {
  cloneElement,
  isValidElement,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';

const useIsoLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect;
import { createPortal } from 'react-dom';

type TooltipSide = 'top' | 'bottom';

type TooltipProps = {
  content: string;
  children: React.ReactElement;
  side?: TooltipSide;
  delay?: number;
  className?: string;
};

type Coords = { top: number; left: number; actualSide: TooltipSide };

function canUseHover() {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return window.matchMedia('(hover: hover) and (pointer: fine)').matches;
}

export default function Tooltip({
  content,
  children,
  side = 'top',
  delay = 450,
  className = '',
}: TooltipProps) {
  const id = useId();
  const triggerRef = useRef<HTMLElement | null>(null);
  const tooltipRef = useRef<HTMLDivElement | null>(null);
  const showTimer = useRef<number | null>(null);
  const hideTimer = useRef<number | null>(null);
  const [open, setOpen] = useState(false);
  const [rendered, setRendered] = useState(false);
  const [coords, setCoords] = useState<Coords | null>(null);
  const [hoverCapable, setHoverCapable] = useState(false);

  useEffect(() => {
    setHoverCapable(canUseHover());
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(hover: hover) and (pointer: fine)');
    const onChange = () => setHoverCapable(mq.matches);
    mq.addEventListener?.('change', onChange);
    return () => mq.removeEventListener?.('change', onChange);
  }, []);

  const clearTimers = useCallback(() => {
    if (showTimer.current) {
      window.clearTimeout(showTimer.current);
      showTimer.current = null;
    }
    if (hideTimer.current) {
      window.clearTimeout(hideTimer.current);
      hideTimer.current = null;
    }
  }, []);

  const hide = useCallback(() => {
    clearTimers();
    setOpen(false);
    // keep rendered briefly for fade-out
    hideTimer.current = window.setTimeout(() => {
      setRendered(false);
      setCoords(null);
    }, 120);
  }, [clearTimers]);

  const updatePosition = useCallback(() => {
    const trigger = triggerRef.current;
    const tip = tooltipRef.current;
    if (!trigger || !tip) return;
    const rect = trigger.getBoundingClientRect();
    const tipRect = tip.getBoundingClientRect();
    const gap = 10;
    const margin = 8;

    let actualSide = side;
    let top = actualSide === 'top'
      ? rect.top - tipRect.height - gap
      : rect.bottom + gap;

    // flip if clipped
    if (actualSide === 'top' && top < margin) {
      actualSide = 'bottom';
      top = rect.bottom + gap;
    } else if (actualSide === 'bottom' && top + tipRect.height > window.innerHeight - margin) {
      actualSide = 'top';
      top = rect.top - tipRect.height - gap;
    }

    let left = rect.left + rect.width / 2 - tipRect.width / 2;
    left = Math.max(margin, Math.min(left, window.innerWidth - tipRect.width - margin));

    setCoords({ top, left, actualSide });
  }, [side]);

  const show = useCallback(() => {
    if (!hoverCapable || !content) return;
    clearTimers();
    showTimer.current = window.setTimeout(() => {
      setRendered(true);
      // position after mount
      requestAnimationFrame(() => {
        setOpen(true);
        requestAnimationFrame(() => {
          updatePosition();
        });
      });
    }, delay);
  }, [hoverCapable, content, clearTimers, delay, updatePosition]);

  useIsoLayoutEffect(() => {
    if (!rendered) return;
    updatePosition();
  }, [rendered, content, updatePosition]);

  useEffect(() => {
    if (!rendered) return;
    const onReposition = () => updatePosition();
    window.addEventListener('scroll', onReposition, true);
    window.addEventListener('resize', onReposition);
    return () => {
      window.removeEventListener('scroll', onReposition, true);
      window.removeEventListener('resize', onReposition);
    };
  }, [rendered, updatePosition]);

  useEffect(() => () => clearTimers(), [clearTimers]);

  if (!isValidElement(children)) return children;

  const child = children as React.ReactElement<any>;
  const existingRef = (child as any).ref;

  const setRefs = (node: HTMLElement | null) => {
    triggerRef.current = node;
    if (typeof existingRef === 'function') existingRef(node);
    else if (existingRef && typeof existingRef === 'object') existingRef.current = node;
  };

  const triggerProps: Record<string, any> = {
    ref: setRefs,
    onMouseEnter: (e: React.MouseEvent) => {
      child.props.onMouseEnter?.(e);
      show();
    },
    onMouseLeave: (e: React.MouseEvent) => {
      child.props.onMouseLeave?.(e);
      hide();
    },
    onFocus: (e: React.FocusEvent) => {
      child.props.onFocus?.(e);
      show();
    },
    onBlur: (e: React.FocusEvent) => {
      child.props.onBlur?.(e);
      hide();
    },
    onKeyDown: (e: React.KeyboardEvent) => {
      child.props.onKeyDown?.(e);
      if (e.key === 'Escape') hide();
    },
    'aria-describedby': rendered ? id : child.props['aria-describedby'],
  };

  // Do not interfere on touch-only devices: keep aria-labels on triggers themselves.
  const cloned = cloneElement(child, triggerProps);

  const tooltipNode = rendered && typeof document !== 'undefined'
    ? createPortal(
        <div
          ref={tooltipRef}
          id={id}
          role="tooltip"
          className={[
'pointer-events-none fixed z-[10050] whitespace-nowrap rounded-[6px] bg-[#1f2937] px-2.5 py-1.5 text-[12px] font-medium leading-snug text-white shadow-[0_8px_20px_rgba(0,0,0,0.22)]',
          'transition-opacity duration-150 ease-out',
          open && coords ? 'opacity-100' : 'opacity-0',
          className,
        ].join(' ')}
          style={{
            top: coords?.top ?? -9999,
            left: coords?.left ?? -9999,
            width: 'max-content',
            maxWidth: 'min(240px, calc(100vw - 16px))',
          }}
        >
          <span>{content}</span>
          <span
            aria-hidden="true"
            className="absolute left-1/2 h-2 w-2 -translate-x-1/2 rotate-45 bg-[#1f2937]"
            style={
              coords?.actualSide === 'bottom'
                ? { top: -4 }
                : { bottom: -4 }
            }
          />
        </div>,
        document.body
      )
    : null;

  return (
    <>
      {cloned}
      {tooltipNode}
    </>
  );
}
