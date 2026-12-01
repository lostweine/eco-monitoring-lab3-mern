import mongoose from 'mongoose';

const MeasurementSchema = new mongoose.Schema({
  station_id: { type: String, required: true, index: true },
  measurement_time: { type: Date, required: true, index: true },
  quality: {
    type: String,
    enum: ['valid', 'suspect', 'invalid'],
    default: 'valid',
    index: true,
  },
  invalid_reasons: [{ type: String }],
  pollutants: {
    PM2_5: { type: Number, default: null },
    PM10: { type: Number, default: null },
    NO2: { type: Number, default: null },
    SO2: { type: Number, default: null },
    O3: { type: Number, default: null },
    CO: { type: Number, default: null },
  },
});

MeasurementSchema.index({ station_id: 1, measurement_time: 1 });

export default mongoose.model('Measurement', MeasurementSchema);