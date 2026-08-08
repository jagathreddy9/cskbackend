const express = require('express');
const router = express.Router();
const auth = require('../middleware/auth');
const upload = require('../middleware/upload');
const User = require('../models/User');
const DemoRequest = require('../models/DemoRequest');
const Session = require('../models/Session');
const Review = require('../models/Review');
const Message = require('../models/Message');
const { uploadToCloudinary } = require('../utils/cloudinary');

// @route   GET api/users/tutors
// @desc    Get all tutors (search functionality)
// @access  Private
router.get('/tutors', auth, async (req, res) => {
  try {
    const { skill } = req.query;
    let query = { role: 'Tutor' };
    
    if (skill) {
      query.skills = { $regex: new RegExp(skill, 'i') };
    }

    // Exclude phone from response and other sensitive details if needed for list
    const tutors = await User.find(query).select('-password -phone');
    res.json(tutors);
  } catch (err) {
    console.error(err.message);
    res.status(500).send('Server Error');
  }
});

// @route   GET api/users/:id
// @desc    Get user profile by ID
// @access  Private
router.get('/:id', auth, async (req, res) => {
  try {
    const user = await User.findById(req.params.id).select('-password');
    if (!user) {
      return res.status(404).json({ msg: 'User not found' });
    }
    
    // If requester is learner and looking at tutor, hide phone until negotiation is done (or just always hide it in this route)
    const requester = await User.findById(req.user.id);
    if (requester.role === 'Learner' && user.role === 'Tutor') {
      user.phone = undefined; // Do not send phone
    }

    res.json(user);
  } catch (err) {
    console.error(err.message);
    if (err.kind === 'ObjectId') {
      return res.status(404).json({ msg: 'User not found' });
    }
    res.status(500).send('Server Error');
  }
});

// @route   PUT api/users/profile
// @desc    Update profile
// @access  Private
router.put('/profile', auth, async (req, res) => {
  try {
    const { 
      fullName, 
      phone, 
      gender, 
      age, 
      pursuingYear, 
      course, 
      personalEmail, 
      collegeName,
      skills, 
      availability, 
      experience,
      githubLink,
      linkedinLink
    } = req.body;
    
    let user = await User.findById(req.user.id);

    if (!user) {
      return res.status(404).json({ msg: 'User not found' });
    }

    // Unique checks for personalEmail and phone if updated
    if (personalEmail) {
      const existingPE = await User.findOne({ personalEmail, _id: { $ne: req.user.id } });
      if (existingPE) {
        return res.status(400).json({ msg: 'Personal email is already registered to another account' });
      }
    }
    if (phone) {
      const existingPhone = await User.findOne({ phone, _id: { $ne: req.user.id } });
      if (existingPhone) {
        return res.status(400).json({ msg: 'Phone number is already registered to another account' });
      }
    }

    console.log("[DEBUG] Backend received profile update body:", req.body);
    
    const updateFields = {
      fullName: fullName || user.fullName,
      phone: phone || user.phone,
      gender: gender || user.gender,
      age: parseInt(age) || user.age,
      pursuingYear: pursuingYear || user.pursuingYear,
      course: course || user.course,
      personalEmail: personalEmail || user.personalEmail,
      collegeName: collegeName || user.collegeName,
      isProfileComplete: true
    };

    if (user.role === 'Tutor') {
      updateFields.skills = skills;
      updateFields.availability = availability;
      updateFields.experience = experience;
      updateFields.githubLink = githubLink;
      updateFields.linkedinLink = linkedinLink;
    }

    const updatedUser = await User.findByIdAndUpdate(
      req.user.id, 
      { $set: updateFields }, 
      { new: true, runValidators: false, strict: false }
    ).select('-password');

    console.log("[DEBUG] Database updated successfully. Document is now:", JSON.stringify(updatedUser));
    res.json(updatedUser);
  } catch (err) {
    console.error(err.message);
    res.status(500).send('Server Error');
  }
});

// @route   DELETE api/users/profile
// @desc    Delete user account and all related data
// @access  Private
router.delete('/profile', auth, async (req, res) => {
  try {
    const userId = req.user.id;
    const user = await User.findById(userId);
    if (!user) {
      return res.status(404).json({ msg: 'User not found' });
    }

    // Delete associated data
    await DemoRequest.deleteMany({ $or: [{ tutorId: userId }, { learnerId: userId }] });
    await Session.deleteMany({ $or: [{ tutorId: userId }, { learnerId: userId }] });
    await Review.deleteMany({ $or: [{ tutorId: userId }, { learnerId: userId }] });
    await Message.deleteMany({ $or: [{ senderId: userId }, { receiverId: userId }] });
    await User.findByIdAndDelete(userId);

    res.json({ msg: 'Account and all associated records deleted successfully.' });
  } catch (err) {
    console.error(err.message);
    res.status(500).send('Server Error');
  }
});

// @route   POST api/users/uploadResume
// @desc    Upload resume / CV
// @access  Private
router.post('/uploadResume', [auth, upload.single('resume')], async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ msg: 'No file uploaded' });
    }

    const fileUrl = await uploadToCloudinary(req.file.buffer, 'campus_skill_connect/resumes', 'raw');

    let user = await User.findById(req.user.id);
    user.resume = fileUrl;
    await user.save();

    res.json({ resume: user.resume });
  } catch (err) {
    console.error('Resume upload error:', err.message);
    res.status(500).send('Server Error');
  }
});

// @route   POST api/users/uploadPhoto
// @desc    Upload profile photo
// @access  Private
router.post('/uploadPhoto', [auth, upload.single('profilePhoto')], async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ msg: 'No file uploaded' });
    }

    const fileUrl = await uploadToCloudinary(req.file.buffer, 'campus_skill_connect/profiles', 'image');

    let user = await User.findById(req.user.id);
    user.profilePhoto = fileUrl;
    await user.save();

    res.json({ profilePhoto: user.profilePhoto });
  } catch (err) {
    console.error('Photo upload error:', err.message);
    res.status(500).send('Server Error');
  }
});

// @route   POST api/users/:id/rate
// @desc    Rate a tutor
// @access  Private
router.post('/:id/rate', auth, async (req, res) => {
  try {
    const { score, review } = req.body;
    if (req.user.role !== 'Learner') {
      return res.status(403).json({ msg: 'Only learners can rate tutors' });
    }

    let tutor = await User.findById(req.params.id);
    if (!tutor || tutor.role !== 'Tutor') {
      return res.status(404).json({ msg: 'Tutor not found' });
    }

    // Check if learner already rated
    const existingIndex = tutor.ratings.findIndex(r => r.learnerId.toString() === req.user.id);
    if (existingIndex > -1) {
      tutor.ratings[existingIndex].score = score;
      tutor.ratings[existingIndex].review = review;
    } else {
      tutor.ratings.push({ learnerId: req.user.id, score, review });
    }

    // Recalculate average rating
    const totalScore = tutor.ratings.reduce((acc, curr) => acc + curr.score, 0);
    tutor.averageRating = totalScore / tutor.ratings.length;

    await tutor.save();
    res.json(tutor);
  } catch (err) {
    console.error(err.message);
    res.status(500).send('Server Error');
  }
});

module.exports = router;
