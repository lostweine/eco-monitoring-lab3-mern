import express from 'express';
import cors from 'cors';
import ecoRoutes from './routes/ecoRoutes.js';

const app = express();

app.use(cors());
app.use(express.json());
app.use('/api/eco', ecoRoutes);

app.get('/', (req, res) => {
  res.json({ status: 'OK', service: 'Eco Monitoring & Environmental Impact API (Lab 3)' });
});

export default app;