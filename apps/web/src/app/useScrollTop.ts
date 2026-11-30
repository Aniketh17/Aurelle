import { useEffect } from 'react';
import { useLocation } from 'react-router';

/** New place, new page: start at the top (back/forward keeps the browser's own restoration). */
export function useScrollTopOnNavigate() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [pathname]);
}
