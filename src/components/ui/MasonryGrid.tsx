'use client';

import { ReactNode, Children, isValidElement } from 'react';

export default function MasonryGrid({ children, className = '' }: { children: ReactNode; className?: string }) {
  const items = Children.toArray(children).filter(isValidElement);
  if (items.length === 0) return null;

  return (
    <div className={`columns-2 sm:columns-3 md:columns-4 xl:columns-5 gap-3 ${className}`}>
      {items.map((child, i) => (
        <div key={i} className="break-inside-avoid mb-3">
          {child}
        </div>
      ))}
    </div>
  );
}
