'use client';

import { usePathname } from 'next/navigation';
import MobileHeader from './MobileHeader';
import Header from './Header';

export default function ResponsiveHeader({
  variant = 'homepage',
  onMenuToggle,
  hideSearch = false,
}: {
  variant?: 'homepage' | 'default';
  onMenuToggle?: () => void;
  hideSearch?: boolean;
}) {
  const pathname = usePathname() || '';
  const isAccountPage = pathname.startsWith('/dashboard') || pathname.startsWith('/notifications');
  const shouldHideSearch = hideSearch || isAccountPage;

  return (
    <div className="w-full">
      <div className="md:hidden">
        <MobileHeader onMenuToggle={onMenuToggle} hideSearch={shouldHideSearch} />
      </div>
      <div className="hidden md:block">
        <Header variant={variant} onMenuToggle={onMenuToggle} hideSearch={shouldHideSearch} />
      </div>
    </div>
  );
}
