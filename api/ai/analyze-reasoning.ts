import type { IncomingMessage, ServerResponse } from 'http';
import { handleAnalyzeReasoning } from '../_lib/aiHandlers';
import { readJsonBody, sendJson } from '../_lib/http';

export default async function handler(
  req: IncomingMessage & { body?: unknown },
  res: ServerResponse
) {
  if (req.method !== 'POST') {
    sendJson(res, 405, { error: 'Method Not Allowed' });
    return;
  }

  try {
    const body = await readJsonBody(req);
    const result = await handleAnalyzeReasoning(body);
    sendJson(res, result.status, result.payload);
  } catch (err) {
    sendJson(res, 400, {
      error: err instanceof Error ? err.message : 'Invalid request body',
    });
  }
}
