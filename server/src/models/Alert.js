import mongoose from 'mongoose';

const AlertSchema = new mongoose.Schema(
  {
    station_id: { type: String, required: true, index: true },
    timestamp: { type: Date, required: true },
    period: { type: String, enum: ['hourly', 'daily'], required: true },
    pollutant: { type: String, required: true },
    value: { type: Number, required: true },
    limit: { type: Number, required: true },
    ratioK: { type: Number, required: true },
  },
  { timestamps: true }
);

export default mongoose.model('Alert', AlertSchema);