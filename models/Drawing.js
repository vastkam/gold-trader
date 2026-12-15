const mongoose = require('mongoose');

// A chart drawing. Points are stored as real UTC time + price, so a line drawn on H4 also shows on H1, M15 and D1.
const DrawingSchema = new mongoose.Schema(
  {
    type: { type: String, enum: ['trend', 'hline', 'rect', 'fib', 'text'], required: true },
    points: [{ _id: false, time: Number, price: Number }],
    color: { type: String, default: '#e2b54a' },
    text: { type: String, default: '' },
    interval: { type: String, default: '1h' }, // timeframe it was drawn on
  },
  { timestamps: true }
);

module.exports = mongoose.model('Drawing', DrawingSchema);
