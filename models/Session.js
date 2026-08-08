const mongoose = require('mongoose');

const SessionSchema = new mongoose.Schema({
  learnerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  tutorId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  demoId: { type: mongoose.Schema.Types.ObjectId, ref: 'DemoRequest' },
  skill: { type: String }, // skill domain being taught
  schedule: { type: Date, required: true },
  sessionMode: { type: String, enum: ['Online', 'Offline'], default: 'Online' },
  meetingLink: { type: String }, // for Online sessions (e.g. Google Meet link)
  location: { type: String }, // for Offline sessions (e.g. library, classroom)
  status: { type: String, enum: ['Confirmed', 'Completed', 'Expired', 'Cancelled'], default: 'Confirmed' }
}, { timestamps: true });

module.exports = mongoose.model('Session', SessionSchema);
