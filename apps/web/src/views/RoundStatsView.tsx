import React, { useCallback, useEffect, useState } from 'react';
import { RoundStatsDetailView } from './RoundStatsDetailView';
import { RoundStatsListView } from './RoundStatsListView';

interface Route {
  mode: 'list' | 'detail';
  pvpId: string;
}

const readRoute = (): Route => {
  const match = window.location.pathname.match(/\/rounds\/([^/?#]+)/i);
  const pvpId = match ? decodeURIComponent(match[1]) : '';
  return pvpId ? { mode: 'detail', pvpId } : { mode: 'list', pvpId: '' };
};

/**
 * Vỏ điều hướng Round statistics: /rounds là màn danh sách, /rounds/<pvpId> là màn chi tiết.
 * Hai màn tách nên mở trận mới luôn tải lại dữ liệu thay vì giữ state của trận trước.
 */
export const RoundStatsView: React.FC = () => {
  const [route, setRoute] = useState<Route>(readRoute);

  useEffect(() => {
    const onPop = (): void => setRoute(readRoute());
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const openDetail = useCallback((pvpId: string): void => {
    window.history.pushState({}, '', `/rounds/${encodeURIComponent(pvpId)}`);
    setRoute({ mode: 'detail', pvpId });
    window.scrollTo({ top: 0 });
  }, []);

  const backToList = useCallback((): void => {
    window.history.pushState({}, '', '/rounds');
    setRoute({ mode: 'list', pvpId: '' });
    window.scrollTo({ top: 0 });
  }, []);

  return route.mode === 'detail' ? (
    <RoundStatsDetailView key={route.pvpId} pvpId={route.pvpId} onBack={backToList} onOpen={openDetail} />
  ) : (
    <RoundStatsListView onOpen={openDetail} />
  );
};
