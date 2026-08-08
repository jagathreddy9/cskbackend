const express = require('express');
const router = express.Router();
const auth = require('../middleware/auth');
const Session = require('../models/Session');
const Connection = require('../models/Connection');
const User = require('../models/User');
const transporter = require('../utils/email');

// @route   GET api/sessions
// @desc    Get all sessions for the logged in user with auto-expiry check
// @access  Private
router.get('/', auth, async (req, res) => {
  try {
    const query = req.user.role === 'Tutor' 
      ? { tutorId: req.user.id } 
      : { learnerId: req.user.id };

    let sessions = await Session.find(query).populate('learnerId tutorId', ['fullName', 'profilePhoto', 'personalEmail', 'resume', 'collegeEmail']);

    const now = new Date();
    const threeHoursInMs = 3 * 60 * 60 * 1000;

    // Auto-expiry logic: If Confirmed and now > schedule + 3 hours, mark as Expired
    let sessionsToUpdate = sessions.filter(s => 
      s.status === 'Confirmed' && (now - new Date(s.schedule)) > threeHoursInMs
    );

    if (sessionsToUpdate.length > 0) {
      const updatePromises = sessionsToUpdate.map(s => {
        s.status = 'Expired';
        return s.save();
      });
      await Promise.all(updatePromises);
      // Re-fetch or just update local list
      sessions = await Session.find(query).populate('learnerId tutorId', ['fullName', 'profilePhoto', 'personalEmail', 'resume', 'collegeEmail']);
    }

    res.json(sessions);
  } catch (err) {
    console.error(err.message);
    res.status(500).send('Server Error');
  }
});

// @route   POST api/sessions
// @desc    Schedule a session directly by tutor for a connected learner
// @access  Private (Tutor only)
router.post('/', auth, async (req, res) => {
  if (req.user.role !== 'Tutor') {
    return res.status(403).json({ msg: 'Only tutors can schedule sessions directly' });
  }

  try {
    const { learnerId, skill, schedule, sessionMode, meetingLink, location } = req.body;

    if (!learnerId || !skill || !schedule) {
      return res.status(400).json({ msg: 'Please provide all required fields: learnerId, skill, schedule' });
    }

    // Verify connection exists and is accepted
    const connection = await Connection.findOne({
      tutorId: req.user.id,
      learnerId,
      status: 'Accepted'
    });

    if (!connection) {
      return res.status(400).json({ msg: 'You do not have an active connection with this learner' });
    }

    const newSession = new Session({
      tutorId: req.user.id,
      learnerId,
      skill,
      schedule,
      sessionMode: sessionMode || 'Online',
      meetingLink: sessionMode === 'Online' ? meetingLink : undefined,
      location: sessionMode === 'Offline' ? location : undefined,
      status: 'Confirmed'
    });

    const session = await newSession.save();

    // Populate learner and tutor details for the email
    const learner = await User.findById(learnerId);
    const tutor = await User.findById(req.user.id);

    if (learner && tutor) {
      const formattedDate = new Date(schedule).toLocaleString();
      const sessionDetailsHtml = sessionMode === 'Online' 
        ? `<p style="margin: 0 0 8px 0;"><strong>Meeting Link:</strong> <a href="${meetingLink}" style="color: #38bdf8; text-decoration: underline;">${meetingLink}</a></p>`
        : `<p style="margin: 0 0 8px 0;"><strong>Location:</strong> ${location}</p>`;

      const mailOptions = {
        from: process.env.EMAIL_USER || 'campusskillconnect.csk@gmail.com',
        to: learner.collegeEmail,
        subject: 'Campus Skill Connect - New Session Scheduled',
        html: `
          <div style="font-family: sans-serif; max-width: 500px; margin: auto; padding: 20px; border: 1px solid #e2e8f0; border-radius: 8px; background-color: #0f172a; color: #f8fafc;">
            <h2 style="color: #38bdf8; text-align: center;">Session Scheduled</h2>
            <p>Hello <strong>${learner.fullName}</strong>,</p>
            <p>Tutor <strong>${tutor.fullName}</strong> has scheduled a new learning session with you.</p>
            <div style="background-color: rgba(255, 255, 255, 0.05); padding: 15px; border-radius: 6px; margin: 20px 0; border: 1px solid rgba(255, 255, 255, 0.1);">
              <p style="margin: 0 0 8px 0;"><strong>Skill / Domain:</strong> ${skill}</p>
              <p style="margin: 0 0 8px 0;"><strong>Date & Time:</strong> ${formattedDate}</p>
              <p style="margin: 0 0 8px 0;"><strong>Mode:</strong> ${sessionMode}</p>
              ${sessionDetailsHtml}
            </div>
            <p style="text-align: center; margin-top: 25px;">
              <a href="${process.env.FRONTEND_URL || 'http://localhost:5173'}/dashboard" style="background-color: #38bdf8; color: #0f172a; padding: 10px 20px; text-decoration: none; border-radius: 6px; font-weight: bold; display: inline-block;">View on Dashboard</a>
            </p>
          </div>
        `
      };
      transporter.sendMail(mailOptions).catch(err => console.error('[EMAIL ERROR] Failed to send session scheduled email:', err.message));
    }

    res.json(session);
  } catch (err) {
    console.error(err.message);
    res.status(500).send('Server Error');
  }
});

// @route   PUT api/sessions/:id/cancel
// @desc    Cancel a session
// @access  Private (Tutor only)
router.put('/:id/cancel', auth, async (req, res) => {
  try {
    if (req.user.role !== 'Tutor') {
      return res.status(403).json({ msg: 'Only tutors can cancel sessions' });
    }

    let session = await Session.findById(req.params.id);
    if (!session) return res.status(404).json({ msg: 'Session not found' });

    if (session.tutorId.toString() !== req.user.id) {
      return res.status(401).json({ msg: 'Not authorized' });
    }

    if (session.status !== 'Confirmed') {
      return res.status(400).json({ msg: `Cannot cancel a session that is already ${session.status.toLowerCase()}` });
    }

    session.status = 'Cancelled';
    await session.save();

    // Send email to learner
    const learner = await User.findById(session.learnerId);
    const tutor = await User.findById(session.tutorId);

    if (learner && tutor) {
      const formattedDate = new Date(session.schedule).toLocaleString();
      const mailOptions = {
        from: process.env.EMAIL_USER || 'campusskillconnect.csk@gmail.com',
        to: learner.collegeEmail,
        subject: 'Campus Skill Connect - Session Cancelled',
        html: `
          <div style="font-family: sans-serif; max-width: 500px; margin: auto; padding: 20px; border: 1px solid #e2e8f0; border-radius: 8px; background-color: #0f172a; color: #f8fafc;">
            <h2 style="color: #f87171; text-align: center;">Session Cancelled</h2>
            <p>Hello <strong>${learner.fullName}</strong>,</p>
            <p>Tutor <strong>${tutor.fullName}</strong> has cancelled the scheduled learning session for <strong>${session.skill || 'your skill domain'}</strong>.</p>
            <div style="background-color: rgba(255, 255, 255, 0.05); padding: 15px; border-radius: 6px; margin: 20px 0; border: 1px solid rgba(255, 255, 255, 0.1);">
              <p style="margin: 0 0 8px 0;"><strong>Skill:</strong> ${session.skill || 'N/A'}</p>
              <p style="margin: 0 0 8px 0;"><strong>Scheduled Time:</strong> ${formattedDate}</p>
              <p style="margin: 0;"><strong>Status:</strong> <span style="color: #f87171; font-weight: bold;">Cancelled</span></p>
            </div>
            <p>Please check your dashboard to connect with the tutor again or schedule another session.</p>
            <p style="text-align: center; margin-top: 25px;">
              <a href="${process.env.FRONTEND_URL || 'http://localhost:5173'}/dashboard" style="background-color: #38bdf8; color: #0f172a; padding: 10px 20px; text-decoration: none; border-radius: 6px; font-weight: bold; display: inline-block;">Go to Dashboard</a>
            </p>
          </div>
        `
      };
      transporter.sendMail(mailOptions).catch(err => console.error('[EMAIL ERROR] Failed to send session cancellation email:', err.message));
    }

    res.json(session);
  } catch (err) {
    console.error(err.message);
    res.status(500).send('Server Error');
  }
});

// @route   PUT api/sessions/:id/complete
// @desc    Mark session as completed
// @access  Private (Tutor only)
router.put('/:id/complete', auth, async (req, res) => {
  try {
    if (req.user.role !== 'Tutor') {
      return res.status(403).json({ msg: 'Only tutors can mark sessions as completed' });
    }

    let session = await Session.findById(req.params.id);
    if (!session) return res.status(404).json({ msg: 'Session not found' });

    if (session.tutorId.toString() !== req.user.id) {
      return res.status(401).json({ msg: 'Not authorized' });
    }

    session.status = 'Completed';
    await session.save();
    res.json(session);
  } catch (err) {
    console.error(err.message);
    res.status(500).send('Server Error');
  }
});

module.exports = router;
