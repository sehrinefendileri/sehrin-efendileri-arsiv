import archiveRoutes from './routes/archiveRoutes.js';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import indexRoutes from './routes/indexRoutes.js';
import statusRoutes from './routes/statusRoutes.js';
import { authMiddleware } from './middleware/authMiddleware.js';
import { startMonitoring } from './services/monitoringService.js';

const app = express();
const __dirname = path.dirname(fileURLToPath(import.meta.url));

app.set('trust proxy', 1);
app.use(authMiddleware);

app.post('/api/cron', async (req, res) => {
  try {
    await startMonitoring();

    return res.status(200).json({
      ok: true,
      message: 'İzleme çağrısı tamamlandı.'
    });
  } catch (err) {
    console.error('❌ Cron hatası:', err.message);

    return res.status(500).json({
      ok: false,
      message: 'İzleme çağrısı başarısız.'
    });
  }
});

app.use('/api/archive', archiveRoutes);
app.use(express.static(path.join(__dirname, 'public')));
app.use('/', indexRoutes);
app.use('/status', statusRoutes);

export default app;