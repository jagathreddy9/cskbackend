const mongoose = require('mongoose');

const ConnectionSchema = new mongoose.Schema({
  learnerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  tutorId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  skill: { type: String, required: true },
  description: { type: String, required: true },
  status: { type: String, enum: ['Pending', 'Accepted', 'Rejected'], default: 'Pending' },
  ratingSubmitted: { type: Boolean, default: false }
}, { timestamps: true });

module.exports = mongoose.model('Connection', ConnectionSchema);
