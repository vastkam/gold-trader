const mongoose = require('mongoose');

// Simple key/value settings (for example which strategy drives the live signals).
const SettingSchema = new mongoose.Schema({ key: { type: String, unique: true }, value: mongoose.Schema.Types.Mixed }, { timestamps: true });
module.exports = mongoose.model('Setting', SettingSchema);
