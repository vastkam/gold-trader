const mongoose = require('mongoose');

// Website login. The password is stored only as a bcrypt hash.
const UserSchema = new mongoose.Schema({
  username: { type: String, unique: true, required: true, lowercase: true, trim: true },
  name: { type: String, default: '' },
  passwordHash: { type: String, required: true },
  role: { type: String, default: 'admin' },
  sessionVersion: { type: Number, default: 1 }, // bump to log out every device
  lastLoginAt: Date,
}, { timestamps: true });
module.exports = mongoose.model('User', UserSchema);
