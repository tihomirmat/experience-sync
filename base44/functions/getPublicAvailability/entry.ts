import { createClientFromRequest } from 'npm:@base44/sdk@0.8.70';
import { asError } from '../../shared/access.ts';
import { schedule } from '../../shared/schedule.ts';

export default async function (req) {
  try {
    const client = createClientFromRequest(req);
    return await schedule(client, await req.json().catch(() => ({})));
  } catch (error) {
    return asError(error);
  }
}
