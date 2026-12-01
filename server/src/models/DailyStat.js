import mongoose from 'mongoose';

const DailyStatSchema = new mongoose.Schema({
  station_id: { type: String, required: true, index: true },
  day: { type: String, required: true }, // YYYY-MM-DD за Europe/Kyiv
  pollutant: { type: String, required: true },
  mean: { type: Number, default: null },
  max8h: { type: Number, default: null },
  hours: { type: Number, required: true },
  complete: { type: Boolean, required: true },
});

DailyStatSchema.index({ station_id: 1, day: 1, pollutant: 1 }, { unique: true });

export default mongoose.model('DailyStat', DailyStatSchema);