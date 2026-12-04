import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  handleAnalyzeReasoning,
  handleComparePeers,
  handleDerivativeHint,
  handleSocraticReply,
} from './api/_lib/aiHandlers.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = 3000;

app.use(express.json({ limit: '1mb' }));

app.post('/api/ai/derivative-hint', async (req, res) => {
  const result = await handleDerivativeHint(req.body ?? {});
  res.status(result.status).json(result.payload);
});

app.post('/api/ai/analyze-reasoning', async (req, res) => {
  const result = await handleAnalyzeReasoning(req.body ?? {});
  res.status(result.status).json(result.payload);
});

app.post('/api/ai/socratic-reply', async (req, res) => {
  const result = await handleSocraticReply(req.body ?? {});
  res.status(result.status).json(result.payload);
});

app.post('/api/ai/compare-peers', async (req, res) => {
  const result = await handleComparePeers(req.body ?? {});
  res.status(result.status).json(result.payload);
});

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
