const mongoose = require('mongoose');

const ProgressSchema = new mongoose.Schema(
  {
    lessonId: { type: Number, required: true, unique: true },
    completedAt: { type: Date, default: Date.now },
    quizCorrect: { type: Boolean, default: false },
  },
  { timestamps: true }
);

module.exports = mongoose.model('Progress', ProgressSchema);
