import { useEffect, useState } from 'react';

function detectMobilePortrait(): boolean {
  if (typeof window === 'undefined') return false;
  const w = window.innerWidth;
  const h = window.innerHeight;
  // Trigger mobile portrait workbench ONLY on narrow portrait phones (<768px portrait or <640px narrow);
  // landscape phones (width > height && >= 640px), tablets (>=768px), and desktops keep the original side-by-side layout untouched.
  return (w < 768 && h >= w) || w < 640;
}

/**
 * Reactive viewport hook distinguishing mobile portrait layout from
 * landscape/tablet/desktop side-by-side layout without altering desktop CSS.
 */
export function useMobilePortrait(): boolean {
  const [isMobilePortrait, setIsMobilePortrait] = useState<boolean>(
    detectMobilePortrait
  );

  useEffect(() => {
    const update = () => setIsMobilePortrait(detectMobilePortrait());
    window.addEventListener('resize', update);
    window.addEventListener('orientationchange', update);
    return () => {
      window.removeEventListener('resize', update);
      window.removeEventListener('orientationchange', update);
    };
  }, []);

  return isMobilePortrait;
}
