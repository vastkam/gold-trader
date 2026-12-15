const mongoose = require('mongoose');

// A daily market briefing (London or New York) and, later, its grade against what actually happened.
const BriefingSchema = new mongoose.Schema(
  {
    kind: { type: String, default: 'london' }, // london | newyork | manual
    day: { type: String, index: true }, // YYYY-MM-DD in Zambia time
    at: { type: Number }, // unix seconds
    bias: { type: String }, // BUY | SELL | STAY_OUT
    data: { type: mongoose.Schema.Types.Mixed },
    grade: { type: mongoose.Schema.Types.Mixed, default: null },
  },
  { timestamps: true }
);

module.exports = mongoose.model('Briefing', BriefingSchema);
