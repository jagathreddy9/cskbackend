const express = require('express');
const router = express.Router();
const auth = require('../middleware/auth');
const Connection = require('../models/Connection');
const User = require('../models/User');
const transporter = require('../utils/email');

// @route   POST api/connections
// @desc    Create a connection request
// @access  Private (Learner only)
router.post('/', auth, async (req, res) => {
  if (req.user.role !== 'Learner') {
    return res.status(403).json({ msg: 'Only learners can initiate connection requests' });
  }

  try {
    const { tutorId, skill, description } = req.body;

    // Check if duplicate pending/accepted request exists
    const existingConnection = await Connection.findOne({
      learnerId: req.user.id,
      tutorId,
      skill,
      status: { $in: ['Pending', 'Accepted'] }
    });

    if (existingConnection) {
      return res.status(400).json({ msg: 'A connection request for this skill is already pending or active' });
    }

    const newConnection = new Connection({
      learnerId: req.user.id,
      tutorId,
      skill,
      description
    });

    const connection = await newConnection.save();

    // Fetch details for email
    const learner = await User.findById(req.user.id);
    const tutor = await User.findById(tutorId);

    if (tutor && learner) {
      const mailOptions = {
        from: process.env.EMAIL_USER || 'campusskillconnect.csk@gmail.com',
        to: tutor.collegeEmail,
        subject: 'Campus Skill Connect - New Direct Connection Request Received',
        html: `
          <div style="font-family: sans-serif; max-width: 500px; margin: auto; padding: 20px; border: 1px solid #e2e8f0; border-radius: 8px; background-color: #0f172a; color: #f8fafc;">
            <h2 style="color: #38bdf8; text-align: center;">New Connection Request</h2>
            <p>Hello <strong>${tutor.fullName}</strong>,</p>
            <p>Learner <strong>${learner.fullName}</strong> wants to connect with you directly for the skill / domain: <strong>${skill}</strong>.</p>
            <div style="background-color: rgba(255, 255, 255, 0.05); padding: 15px; border-radius: 6px; margin: 20px 0; border: 1px solid rgba(255, 255, 255, 0.1);">
              <p style="margin: 0 0 8px 0;"><strong>Skill / Domain:</strong> ${skill}</p>
              <p style="margin: 0;"><strong>Message:</strong> "${description}"</p>
            </div>
            <p style="color: #facc15; font-size: 0.9rem;">* Note: Direct connections do not expire automatically. You can accept or reject this connection at your convenience.</p>
            <p style="text-align: center; margin-top: 25px;">
              <a href="${process.env.FRONTEND_URL || 'http://localhost:5173'}/dashboard" style="background-color: #38bdf8; color: #0f172a; padding: 10px 20px; text-decoration: none; border-radius: 6px; font-weight: bold; display: inline-block;">View on Dashboard</a>
            </p>
          </div>
        `
      };
      transporter.sendMail(mailOptions).catch(err => console.error('[EMAIL ERROR] Failed to send connection request email:', err.message));
    }

    res.json(connection);
  } catch (err) {
    console.error(err.message);
    res.status(500).send('Server Error');
  }
});

// @route   GET api/connections
// @desc    Get all connections for the logged in user
// @access  Private
router.get('/', auth, async (req, res) => {
  try {
    const query = req.user.role === 'Tutor'
      ? { tutorId: req.user.id }
      : { learnerId: req.user.id };

    const connections = await Connection.find(query)
      .populate('learnerId tutorId', ['fullName', 'profilePhoto', 'personalEmail', 'resume', 'collegeName'])
      .sort({ createdAt: -1 });

    res.json(connections);
  } catch (err) {
    console.error(err.message);
    res.status(500).send('Server Error');
  }
});

// @route   PUT api/connections/:id
// @desc    Accept or reject connection request
// @access  Private (Tutor only)
router.put('/:id', auth, async (req, res) => {
  if (req.user.role !== 'Tutor') {
    return res.status(403).json({ msg: 'Only tutors can accept or reject connection requests' });
  }

  try {
    const { status } = req.body;
    if (!['Accepted', 'Rejected'].includes(status)) {
      return res.status(400).json({ msg: 'Invalid connection status' });
    }

    let connection = await Connection.findById(req.params.id);
    if (!connection) {
      return res.status(404).json({ msg: 'Connection request not found' });
    }

    if (connection.tutorId.toString() !== req.user.id) {
      return res.status(401).json({ msg: 'Not authorized' });
    }

    connection.status = status;
    await connection.save();

    // Populate learner and tutor info for the email
    const populatedConnection = await Connection.findById(connection._id).populate('learnerId tutorId');
    if (populatedConnection && populatedConnection.learnerId && populatedConnection.tutorId) {
      const isAccepted = status === 'Accepted';
      const mailOptions = {
        from: process.env.EMAIL_USER || 'campusskillconnect.csk@gmail.com',
        to: populatedConnection.learnerId.collegeEmail,
        subject: `Campus Skill Connect - Connection Request ${status}`,
        html: `
          <div style="font-family: sans-serif; max-width: 500px; margin: auto; padding: 20px; border: 1px solid #e2e8f0; border-radius: 8px; background-color: #0f172a; color: #f8fafc;">
            <h2 style="color: ${isAccepted ? '#4ade80' : '#f87171'}; text-align: center;">Connection Request ${status}</h2>
            <p>Hello <strong>${populatedConnection.learnerId.fullName}</strong>,</p>
            <p>Your connection request for the domain <strong>${populatedConnection.skill}</strong> has been <strong>${status.toLowerCase()}</strong> by Tutor <strong>${populatedConnection.tutorId.fullName}</strong>.</p>
            
            <div style="background-color: rgba(255, 255, 255, 0.05); padding: 15px; border-radius: 6px; margin: 20px 0; border: 1px solid rgba(255, 255, 255, 0.1);">
              <p style="margin: 0 0 8px 0;"><strong>Skill / Domain:</strong> ${populatedConnection.skill}</p>
              <p style="margin: 0;"><strong>Status:</strong> <span style="color: ${isAccepted ? '#4ade80' : '#f87171'}; font-weight: bold;">${status}</span></p>
            </div>
            
            ${isAccepted ? `
              <p>You are now connected! You can open a Chat and rate the tutor on your dashboard under the Connections tab.</p>
              <p style="text-align: center; margin-top: 25px;">
                <a href="${process.env.FRONTEND_URL || 'http://localhost:5173'}/dashboard" style="background-color: #38bdf8; color: #0f172a; padding: 10px 20px; text-decoration: none; border-radius: 6px; font-weight: bold; display: inline-block;">Go to Dashboard</a>
              </p>
            ` : `<p>Feel free to search for other tutors in the Find a Tutor section of your dashboard.</p>`}
          </div>
        `
      };
      transporter.sendMail(mailOptions).catch(err => console.error('[EMAIL ERROR] Failed to send connection status email:', err.message));
    }

    res.json(connection);
  } catch (err) {
    console.error(err.message);
    res.status(500).send('Server Error');
  }
});

// @route   POST api/connections/:id/rate
// @desc    Rate tutor after connection establishment
// @access  Private (Learner only)
router.post('/:id/rate', auth, async (req, res) => {
  if (req.user.role !== 'Learner') {
    return res.status(403).json({ msg: 'Only learners can rate tutors' });
  }

  try {
    const { score, review } = req.body;
    if (!score || score < 1 || score > 5) {
      return res.status(400).json({ msg: 'Please provide a score between 1 and 5' });
    }

    let connection = await Connection.findById(req.params.id);
    if (!connection) {
      return res.status(404).json({ msg: 'Connection not found' });
    }

    if (connection.learnerId.toString() !== req.user.id) {
      return res.status(401).json({ msg: 'Not authorized to rate for this connection' });
    }

    if (connection.status !== 'Accepted') {
      return res.status(400).json({ msg: 'Cannot rate until connection is accepted' });
    }

    if (connection.ratingSubmitted) {
      return res.status(400).json({ msg: 'Rating has already been submitted for this connection' });
    }

    let tutor = await User.findById(connection.tutorId);
    if (!tutor) {
      return res.status(404).json({ msg: 'Tutor not found' });
    }

    // Add rating to tutor ratings array
    const existingIndex = tutor.ratings.findIndex(r => r.learnerId.toString() === req.user.id);
    if (existingIndex > -1) {
      tutor.ratings[existingIndex].score = score;
      tutor.ratings[existingIndex].review = review || '';
    } else {
      tutor.ratings.push({ learnerId: req.user.id, score, review: review || '' });
    }

    // Recalculate averageRating
    const totalScore = tutor.ratings.reduce((acc, curr) => acc + curr.score, 0);
    tutor.averageRating = totalScore / tutor.ratings.length;

    await tutor.save();

    // Mark connection rating as submitted
    connection.ratingSubmitted = true;
    await connection.save();

    res.json({ msg: 'Rating submitted successfully', connection, tutor });
  } catch (err) {
    console.error(err.message);
    res.status(500).send('Server Error');
  }
});

// @route   DELETE api/connections/:id
// @desc    Disconnect / delete a connection
// @access  Private (Either Learner or Tutor of the connection)
router.delete('/:id', auth, async (req, res) => {
  try {
    let connection = await Connection.findById(req.params.id);
    if (!connection) {
      return res.status(404).json({ msg: 'Connection not found' });
    }

    // Ensure user is part of the connection
    if (connection.learnerId.toString() !== req.user.id && connection.tutorId.toString() !== req.user.id) {
      return res.status(401).json({ msg: 'Not authorized to disconnect' });
    }

    await Connection.findByIdAndDelete(req.params.id);
    res.json({ msg: 'Connection disconnected successfully' });
  } catch (err) {
    console.error(err.message);
    res.status(500).send('Server Error');
  }
});

module.exports = router;
