const express = require('express');
const router = express.Router();
const auth = require('../middleware/auth');
const DemoRequest = require('../models/DemoRequest');
const Session = require('../models/Session');
const User = require('../models/User');
const transporter = require('../utils/email');

// @route   POST api/requests
// @desc    Create a demo request
// @access  Private (Learner only)
router.post('/', auth, async (req, res) => {
  try {
    const { tutorId, skill, description, requestedTime } = req.body;

    const newRequest = new DemoRequest({
      learnerId: req.user.id,
      tutorId,
      skill,
      description,
      requestedTime
    });

    const request = await newRequest.save();

    // Fetch learner and tutor details for email
    const learner = await User.findById(req.user.id);
    const tutor = await User.findById(tutorId);

    if (tutor && learner) {
      const mailOptions = {
        from: process.env.EMAIL_USER || 'campusskillconnect.csk@gmail.com',
        to: tutor.collegeEmail,
        subject: 'Campus Skill Connect - New Demo Request Received',
        html: `
          <div style="font-family: sans-serif; max-width: 500px; margin: auto; padding: 20px; border: 1px solid #e2e8f0; border-radius: 8px; background-color: #0f172a; color: #f8fafc;">
            <h2 style="color: #38bdf8; text-align: center;">New Demo Request</h2>
            <p>Hello <strong>${tutor.fullName}</strong>,</p>
            <p>You have received a new Demo Request from student <strong>${learner.fullName}</strong>.</p>
            <div style="background-color: rgba(255, 255, 255, 0.05); padding: 15px; border-radius: 6px; margin: 20px 0; border: 1px solid rgba(255, 255, 255, 0.1);">
              <p style="margin: 0 0 8px 0;"><strong>Skill:</strong> ${skill}</p>
              <p style="margin: 0 0 8px 0;"><strong>Preferred Time:</strong> ${new Date(requestedTime).toLocaleString()}</p>
              <p style="margin: 0;"><strong>Message:</strong> "${description}"</p>
            </div>
            <p style="text-align: center; margin-top: 25px;">
              <a href="${process.env.FRONTEND_URL || 'http://localhost:5173'}/dashboard" style="background-color: #38bdf8; color: #0f172a; padding: 10px 20px; text-decoration: none; border-radius: 6px; font-weight: bold; display: inline-block;">View on Dashboard</a>
            </p>
          </div>
        `
      };
      transporter.sendMail(mailOptions).catch(err => console.error('[EMAIL ERROR] Failed to send demo request email:', err.message));
    }

    res.json(request);
  } catch (err) {
    console.error(err.message);
    res.status(500).send('Server Error');
  }
});

// @route   GET api/requests
// @desc    Get all requests for the logged in user
// @access  Private
router.get('/', auth, async (req, res) => {
  try {
    // Depending on role, get relevant requests
    const query = req.user.role === 'Tutor' 
      ? { tutorId: req.user.id } 
      : { learnerId: req.user.id };

    let requests = await DemoRequest.find(query).populate('learnerId tutorId', ['fullName', 'profilePhoto', 'personalEmail', 'resume']);

    const now = new Date();
    // Auto-expiry for pending requests past their date
    let requestsToUpdate = requests.filter(r => 
      r.status === 'Pending' && r.requestedTime && new Date(r.requestedTime) < now
    );

    if (requestsToUpdate.length > 0) {
      await DemoRequest.updateMany(
        { _id: { $in: requestsToUpdate.map(r => r._id) } },
        { $set: { status: 'Expired' } }
      );
      requests = await DemoRequest.find(query).populate('learnerId tutorId', ['fullName', 'profilePhoto', 'personalEmail', 'resume']);
    }

    res.json(requests);
  } catch (err) {
    console.error(err.message);
    res.status(500).send('Server Error');
  }
});

// @route   PUT api/requests/:id
// @desc    Update request status (Accept/Reject)
// @access  Private (Tutor only)
router.put('/:id', auth, async (req, res) => {
  try {
    const { status, scheduledTime } = req.body;
    let request = await DemoRequest.findById(req.params.id);

    if (!request) return res.status(404).json({ msg: 'Request not found' });

    // Make sure user owns request
    if (request.tutorId.toString() !== req.user.id) {
      return res.status(401).json({ msg: 'Not authorized' });
    }

    request.status = status;
    if (scheduledTime) request.scheduledTime = scheduledTime;

    await request.save();

    // Populate learner and tutor info for the email
    const populatedRequest = await DemoRequest.findById(request._id).populate('learnerId tutorId');
    if (populatedRequest && populatedRequest.learnerId && populatedRequest.tutorId) {
      const isAccepted = status === 'Accepted';
      const mailOptions = {
        from: process.env.EMAIL_USER || 'campusskillconnect.csk@gmail.com',
        to: populatedRequest.learnerId.collegeEmail,
        subject: `Campus Skill Connect - Demo Request ${status}`,
        html: `
          <div style="font-family: sans-serif; max-width: 500px; margin: auto; padding: 20px; border: 1px solid #e2e8f0; border-radius: 8px; background-color: #0f172a; color: #f8fafc;">
            <h2 style="color: ${isAccepted ? '#4ade80' : '#f87171'}; text-align: center;">Demo Request ${status}</h2>
            <p>Hello <strong>${populatedRequest.learnerId.fullName}</strong>,</p>
            <p>Your Demo Request for <strong>${populatedRequest.skill}</strong> has been <strong>${status.toLowerCase()}</strong> by Tutor <strong>${populatedRequest.tutorId.fullName}</strong>.</p>
            
            <div style="background-color: rgba(255, 255, 255, 0.05); padding: 15px; border-radius: 6px; margin: 20px 0; border: 1px solid rgba(255, 255, 255, 0.1);">
              <p style="margin: 0 0 8px 0;"><strong>Skill:</strong> ${populatedRequest.skill}</p>
              <p style="margin: 0 0 8px 0;"><strong>Status:</strong> <span style="color: ${isAccepted ? '#4ade80' : '#f87171'}; font-weight: bold;">${status}</span></p>
              ${isAccepted && populatedRequest.scheduledTime ? `<p style="margin: 0;"><strong>Scheduled Time:</strong> ${new Date(populatedRequest.scheduledTime).toLocaleString()}</p>` : ''}
            </div>
            
            ${isAccepted ? `
              <p>You can now open a Chat with them in your dashboard to negotiate the price and establish a learning session.</p>
              <p style="text-align: center; margin-top: 25px;">
                <a href="${process.env.FRONTEND_URL || 'http://localhost:5173'}/dashboard" style="background-color: #38bdf8; color: #0f172a; padding: 10px 20px; text-decoration: none; border-radius: 6px; font-weight: bold; display: inline-block;">Go to Dashboard</a>
              </p>
            ` : `<p>Feel free to search for other tutors in the Find a Tutor section of your dashboard.</p>`}
          </div>
        `
      };
      transporter.sendMail(mailOptions).catch(err => console.error('[EMAIL ERROR] Failed to send demo status email:', err.message));
    }

    res.json(request);
  } catch (err) {
    console.error(err.message);
    res.status(500).send('Server Error');
  }
});

// @route   POST api/requests/:id/session
// @desc    Create session after price negotiation
// @access  Private (Can be initiated by tutor or learner)
router.post('/:id/session', auth, async (req, res) => {
  try {
    const { schedule, sessionMode, meetingLink, location } = req.body;
    const request = await DemoRequest.findById(req.params.id);

    if (!request) return res.status(404).json({ msg: 'Request not found' });
    if (request.status !== 'Accepted') return res.status(400).json({ msg: 'Demo must be accepted first' });

    const newSession = new Session({
      learnerId: request.learnerId,
      tutorId: request.tutorId,
      demoId: request._id,
      skill: request.skill,
      schedule,
      sessionMode: sessionMode || 'Online',
      meetingLink: sessionMode === 'Online' ? meetingLink : undefined,
      location: sessionMode === 'Offline' ? location : undefined,
      status: 'Confirmed'
    });

    const session = await newSession.save();

    // Send email to learner
    const learner = await User.findById(request.learnerId);
    const tutor = await User.findById(request.tutorId);

    if (learner && tutor) {
      const formattedDate = new Date(schedule).toLocaleString();
      const sessionDetailsHtml = sessionMode === 'Online' 
        ? `<p style="margin: 0 0 8px 0;"><strong>Meeting Link:</strong> <a href="${meetingLink}" style="color: #38bdf8; text-decoration: underline;">${meetingLink}</a></p>`
        : `<p style="margin: 0 0 8px 0;"><strong>Location:</strong> ${location}</p>`;

      const mailOptions = {
        from: process.env.EMAIL_USER || 'campusskillconnect.csk@gmail.com',
        to: learner.collegeEmail,
        subject: 'Campus Skill Connect - New Session Scheduled from Demo',
        html: `
          <div style="font-family: sans-serif; max-width: 500px; margin: auto; padding: 20px; border: 1px solid #e2e8f0; border-radius: 8px; background-color: #0f172a; color: #f8fafc;">
            <h2 style="color: #38bdf8; text-align: center;">Session Scheduled</h2>
            <p>Hello <strong>${learner.fullName}</strong>,</p>
            <p>A new learning session has been scheduled following your Demo Request for <strong>${request.skill}</strong> with Tutor <strong>${tutor.fullName}</strong>.</p>
            <div style="background-color: rgba(255, 255, 255, 0.05); padding: 15px; border-radius: 6px; margin: 20px 0; border: 1px solid rgba(255, 255, 255, 0.1);">
              <p style="margin: 0 0 8px 0;"><strong>Skill / Domain:</strong> ${request.skill}</p>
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
      transporter.sendMail(mailOptions).catch(err => console.error('[EMAIL ERROR] Failed to send session email:', err.message));
    }

    res.json(session);
  } catch (err) {
    console.error(err.message);
    res.status(500).send('Server Error');
  }
});

module.exports = router;
