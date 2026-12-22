import { MutationCache, QueryCache, QueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';


export const queryClientInstance = new QueryClient({
  queryCache: new QueryCache({ onError: () => toast.error('Podatkov ni bilo mogoče naložiti. Osvežite stran.', { id: 'query-error' }) }),
  mutationCache: new MutationCache({ onError: (error, _variables, _context, mutation) => {
    if (!mutation.options.onError) toast.error(error?.data?.error || 'Spremembe ni bilo mogoče shraniti.');
  } }),
	defaultOptions: {
		queries: {
			refetchOnWindowFocus: false,
			retry: 1,
		},
	},
});