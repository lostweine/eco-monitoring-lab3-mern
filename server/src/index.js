import mongoose from 'mongoose';
import dotenv from 'dotenv';
import app from './app.js';

dotenv.config();

const PORT = process.env.PORT || 3000;
const MONGO_URI = process.env.MONGO_URI;

mongoose
  .connect(MONGO_URI)
  .then(() => {
    console.log('Успішно підключено до MongoDB!');
    app.listen(PORT, () => {
      console.log(`Сервер ЛР3 запущено на http://localhost:${PORT}`);
    });
  })
  .catch((err) => {
    console.error('Помилка підключення до MongoDB:', err.message);
  });