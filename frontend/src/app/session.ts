import { useQuery, QueryClient } from '@tanstack/react-query'
import { api, ApiError } from '@/api'

export const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 15_000, refetchOnWindowFocus: false, retry: (n, e) => !(e instanceof ApiError && e.status < 500 && e.status !== 0) && n < 2 } },
})

export const useMe = () => useQuery({ queryKey: ['me'], queryFn: () => api.me(), retry: false, staleTime: 60_000 })
export const useSignInOptions = () => useQuery({ queryKey: ['signin-options'], queryFn: () => api.signInOptions(), staleTime: 60_000 })
export const useExamples = () => useQuery({ queryKey: ['examples'], queryFn: () => api.exampleVideos(), staleTime: 300_000 })
export const useDocuments = () => useQuery({ queryKey: ['documents'], queryFn: () => api.documents(), refetchInterval: (q) => (q.state.data?.items.some((d) => d.status.stage !== 'ready' && d.status.stage !== 'failed') ? 1500 : false) })
export const useProgress = () => useQuery({ queryKey: ['progress'], queryFn: () => api.progress() })
export const useVoices = () => useQuery({ queryKey: ['voices'], queryFn: () => api.voices(), staleTime: 300_000 })
export const usePlans = () => useQuery({ queryKey: ['plans'], queryFn: () => api.plans(), staleTime: 300_000 })

export type UsageLevel = 'ok' | 'warning' | 'reached'
export function useUsage() {
  const query = useQuery({ queryKey: ['usage'], queryFn: () => api.usage(), refetchInterval: 30_000 })
  const u = query.data
  const total = u ? u.limit_seconds + u.extra_seconds : 0
  const ratio = u && total ? u.used_seconds / total : 0
  const level: UsageLevel = ratio >= 1 ? 'reached' : ratio >= 0.8 ? 'warning' : 'ok'
  return { ...query, ratio, level, remaining: u ? Math.max(0, total - u.used_seconds) : 0, total }
}
