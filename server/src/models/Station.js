import mongoose from 'mongoose';

const StationSchema = new mongoose.Schema(
  {
    station_id: { type: String, required: true, unique: true, trim: true },
    station_name: { type: String, required: true, trim: true },
    city: { type: String, required: true, trim: true },
    population: { type: Number, required: true, min: 1 },
    settlement_type: {
      type: String,
      enum: ['industrial', 'resort', 'residential'],
      default: 'industrial',
    },
    coordinates: {
      lat: Number,
      lon: Number,
    },
  },
  { timestamps: true }
);

export default mongoose.model('Station', StationSchema);