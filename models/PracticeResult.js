const mongoose = require('mongoose');

// One decision in replay practice: what you chose on hidden history, and what happened.
const PracticeResultSchema = new mongoose.Schema(
  {
    barTime: Number,
    choice: { type: String, enum: ['BUY', 'SELL', 'SKIP'] },
    coachSaid: String,
    r: Number,
    result: String,
  },
  { timestamps: true }
);

module.exports = mongoose.model('PracticeResult', PracticeResultSchema);
