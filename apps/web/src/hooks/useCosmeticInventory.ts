import { useCallback, useEffect, useState } from 'react';
import type { CosmeticInventoryView } from '@banpick/shared';
import { useAuthStore } from '../store/useAuthStore';
import { fetchCosmeticInventory } from '../lib/cosmeticApi';

export const useCosmeticInventory = () => {
  const userId = useAuthStore((state) => state.user?.id);
  const [inventory, setInventory] = useState<CosmeticInventoryView | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    if (!userId) {
      setInventory(null);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      setInventory(await fetchCosmeticInventory());
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không tải được tủ đồ');
    } finally {
      setLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    void reload();
  }, [reload]);

  return { inventory, setInventory, loading, error, reload };
};
