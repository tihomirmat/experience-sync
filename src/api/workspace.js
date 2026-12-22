import { base44 as client } from '@/api/base44Client';
// User access is resolved by the backend with the current membership on every call.
const entities = new Proxy(/** @type {typeof client.entities} */ ({}), {
  get(_, model) {
    return new Proxy({}, {
      get(_, op) {
        return async (...args) => {
          const { data } = await client.functions.invoke('workspaceData', { model, op, args });
          if (data?.error || !Object.hasOwn(data || {}, 'result')) throw new Error(data?.error || 'Napaka pri nalaganju podatkov.');
          return data.result;
        };
      }
    });
  }
});
export const base44 = { entities, auth: client.auth, functions: client.functions, integrations: client.integrations };
