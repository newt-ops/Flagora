import { useQuery, useQueryClient } from '@tanstack/react-query';
import { fetchActiveBattles } from '../services/apiClient.js';

export function useActiveBattles(sessionToken: string | null) {
  const queryClient = useQueryClient();

  const query = useQuery({
    queryKey: ['battles', 'active', sessionToken],
    queryFn: () => fetchActiveBattles(sessionToken!),
    enabled: Boolean(sessionToken),
    refetchInterval: 15000,
    staleTime: 5000,
  });

  const refetchActiveBattles = () => {
    void queryClient.invalidateQueries({ queryKey: ['battles', 'active'] });
  };

  return {
    activeBattles: query.data?.battles ?? [],
    isLoadingActiveBattles: query.isLoading,
    refetchActiveBattles,
  };
}
