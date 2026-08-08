const express = require('express');
const mongoose = require('mongoose');
const router = express.Router();
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const auth = require('../middleware/auth');
const User = require('../models/User');
const transporter = require('../utils/email');

// Force-add collegeName to schema at runtime to bypass any stale model issues
if (!User.schema.path('collegeName')) {
  User.schema.add({ collegeName: String });
}

// @route   POST api/auth/register
// @desc    Register a user (initiates OTP verification)
// @access  Public
router.post('/register', async (req, res) => {
  // Proactive connection check
  if (mongoose.connection.readyState !== 1) {
    return res.status(503).json({ 
      msg: '🚨 Database Unavailable: The system cannot reach the database cluster. Please verify your Atlas Network Access (IP Whitelist).' 
    });
  }

  try {
    const { role, fullName, collegeEmail, personalEmail, password, phone, gender, age, pursuingYear, course, skills } = req.body;

    // Password regex: 8 to 16 chars, at least one letter and one number
    const passwordRegex = /^(?=.*[a-zA-Z])(?=.*\d)[A-Za-z\d@$!%*#?&]{8,16}$/;
    if (!passwordRegex.test(password)) {
      return res.status(400).json({ msg: 'Password must be 8 to 16 characters long and include at least one letter and one number.' });
    }

    // Check college email explicitly for format you@collegeName.ac.in
    const emailRegex = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9-]+\.ac\.in$/;
    if (!emailRegex.test(collegeEmail)) {
      return res.status(400).json({ msg: 'Please use a valid college email in the format: you@collegeName.ac.in' });
    }

    let user = await User.findOne({ collegeEmail });
    if (user) {
      if (user.isVerified) {
        return res.status(400).json({ msg: 'User already exists' });
      }
      // If user is unverified, check other unique fields for other verified accounts
      if (personalEmail) {
        let checkPE = await User.findOne({ personalEmail, _id: { $ne: user._id } });
        if (checkPE && checkPE.isVerified) {
          return res.status(400).json({ msg: 'Personal email is already registered to another account' });
        }
      }
      if (phone) {
        let checkPhone = await User.findOne({ phone, _id: { $ne: user._id } });
        if (checkPhone && checkPhone.isVerified) {
          return res.status(400).json({ msg: 'Phone number is already registered to another account' });
        }
      }
    } else {
      if (personalEmail) {
        let checkPE = await User.findOne({ personalEmail });
        if (checkPE && checkPE.isVerified) {
          return res.status(400).json({ msg: 'Personal email is already registered to another account' });
        }
      }
      if (phone) {
        let checkPhone = await User.findOne({ phone });
        if (checkPhone && checkPhone.isVerified) {
          return res.status(400).json({ msg: 'Phone number is already registered to another account' });
        }
      }
    }

    // Auto-extract college name from email (e.g., student@mits.ac.in -> MITS)
    const domainPart = collegeEmail.split('@')[1];
    const extractedCollege = domainPart.split('.')[0].toUpperCase();

    // Generate 6-digit OTP and set 2 minutes expiration (120000 ms)
    const otp = Math.floor(100000 + Math.random() * 900000).toString();
    const otpExpires = Date.now() + 2 * 60 * 1000;

    const salt = await bcrypt.genSalt(10);
    const hashedPassword = await bcrypt.hash(password, salt);

    if (user) {
      // Update unverified user details
      user.role = role;
      user.fullName = fullName;
      user.personalEmail = personalEmail;
      user.password = hashedPassword;
      user.phone = phone;
      user.gender = gender;
      user.age = age;
      user.pursuingYear = pursuingYear;
      user.course = course;
      user.skills = skills;
      user.collegeName = extractedCollege;
      user.otp = otp;
      user.otpExpires = otpExpires;
      user.isVerified = false;
    } else {
      user = new User({
        role, 
        fullName, 
        collegeEmail, 
        personalEmail, 
        password: hashedPassword, 
        phone, 
        gender, 
        age, 
        pursuingYear, 
        course, 
        skills,
        collegeName: extractedCollege,
        otp,
        otpExpires,
        isVerified: false
      });
    }

    await user.save();

    // Send OTP to college email
    const mailOptions = {
      from: process.env.EMAIL_USER || 'campusskillconnect.csk@gmail.com',
      to: collegeEmail,
      subject: 'Campus Skill Connect - Email Verification OTP',
      html: `
        <div style="font-family: sans-serif; max-width: 500px; margin: auto; padding: 20px; border: 1px solid #e2e8f0; border-radius: 8px; background-color: #0f172a; color: #f8fafc;">
          <h2 style="color: #38bdf8; text-align: center;">Verify Your College Email</h2>
          <p>Hello <strong>${fullName}</strong>,</p>
          <p>Thank you for registering at Campus Skill Connect. Please use the following 6-digit One-Time Password (OTP) to complete your registration:</p>
          <div style="background-color: rgba(56, 189, 248, 0.1); border: 1px dashed #38bdf8; border-radius: 6px; padding: 15px; font-size: 24px; font-weight: bold; text-align: center; letter-spacing: 4px; color: #38bdf8; margin: 20px 0;">
            ${otp}
          </div>
          <p style="color: #f87171; font-size: 0.9rem; text-align: center;"><strong>Warning:</strong> This OTP is valid for exactly 2 minutes.</p>
          <hr style="border: none; border-top: 1px solid rgba(255, 255, 255, 0.1); margin: 20px 0;" />
          <p style="font-size: 0.8rem; color: #94a3b8; text-align: center;">If you did not request this, you can ignore this email.</p>
        </div>
      `
    };

    await transporter.sendMail(mailOptions);
    console.log(`[DEBUG] Registration OTP email sent to ${collegeEmail}`);

    res.json({ msg: 'Registration initiated. OTP sent to college email ID.', collegeEmail });

  } catch (err) {
    console.error('Registration error:', err.name, err.message);
    res.status(500).json({ msg: 'An internal server error occurred during registration.' });
  }
});

// @route   POST api/auth/login
// @desc    Authenticate user & get token
// @access  Public
router.post('/login', async (req, res) => {
  // Proactive connection check
  if (mongoose.connection.readyState !== 1) {
    return res.status(503).json({ 
      msg: '🚨 Database Connection Error: Please ensure your environment has access to the Atlas Cluster in the Network Access panel.' 
    });
  }

  try {
    const { collegeEmail, password, role } = req.body;

    let user = await User.findOne({ collegeEmail });
    if (!user) {
      return res.status(400).json({ msg: 'Invalid Credentials' });
    }

    if (user.isVerified === false) {
      return res.status(400).json({ msg: 'Please verify your college email ID first.' });
    }

    // Role-based separation check
    if (user.role !== role) {
      return res.status(400).json({ msg: `Access Denied: This account is registered as a ${user.role}.` });
    }

    const isMatch = await bcrypt.compare(password, user.password);
    if (!isMatch) {
      return res.status(400).json({ msg: 'Invalid Credentials' });
    }

    const payload = {
      user: {
        id: user.id,
        role: user.role
      }
    };

    jwt.sign(payload, process.env.JWT_SECRET, { expiresIn: '5d' }, (err, token) => {
      if (err) throw err;
      res.json({ token, user: { id: user.id, fullName: user.fullName, role: user.role, profilePhoto: user.profilePhoto, isProfileComplete: user.isProfileComplete, collegeName: user.collegeName } });
    });
  } catch (err) {
    console.error('Login error:', err.name, err.message);
    const dbErrors = ['MongooseServerSelectionError', 'MongoNetworkError', 'MongoTimeoutError', 'MongoServerError'];
    if (dbErrors.includes(err.name) || err.message.includes('buffering timed out')) {
      return res.status(503).json({ 
        msg: '🚨 Database Unavailable: Please ensure your environment is authorized in the Atlas Network Access panel.' 
      });
    }
    res.status(500).json({ msg: 'An internal server error occurred during login.' });
  }
});

// @route   POST api/auth/verify-otp
// @desc    Verify college email registration OTP
// @access  Public
router.post('/verify-otp', async (req, res) => {
  try {
    const { collegeEmail, otp } = req.body;
    if (!collegeEmail || !otp) {
      return res.status(400).json({ msg: 'Please provide email and OTP code.' });
    }

    let user = await User.findOne({ collegeEmail });
    if (!user) {
      return res.status(400).json({ msg: 'User not found.' });
    }

    if (user.isVerified) {
      return res.status(400).json({ msg: 'User is already verified.' });
    }

    if (!user.otp || user.otp !== otp) {
      return res.status(400).json({ msg: 'Invalid verification OTP code.' });
    }

    if (new Date() > user.otpExpires) {
      return res.status(400).json({ msg: 'OTP code has expired. Please request a new one.' });
    }

    // OTP is valid! Verify user
    user.isVerified = true;
    user.otp = undefined;
    user.otpExpires = undefined;
    await user.save();

    // Log user in
    const payload = {
      user: {
        id: user.id,
        role: user.role
      }
    };

    jwt.sign(payload, process.env.JWT_SECRET, { expiresIn: '5d' }, (err, token) => {
      if (err) throw err;
      res.json({
        token,
        user: {
          id: user.id,
          fullName: user.fullName,
          role: user.role,
          profilePhoto: user.profilePhoto,
          isProfileComplete: user.isProfileComplete,
          collegeName: user.collegeName,
          collegeEmail: user.collegeEmail
        }
      });
    });
  } catch (err) {
    console.error(err.message);
    res.status(500).send('Server Error');
  }
});

// @route   POST api/auth/resend-otp
// @desc    Resend college email registration OTP
// @access  Public
router.post('/resend-otp', async (req, res) => {
  try {
    const { collegeEmail } = req.body;
    if (!collegeEmail) {
      return res.status(400).json({ msg: 'Please provide college email.' });
    }

    let user = await User.findOne({ collegeEmail });
    if (!user) {
      return res.status(400).json({ msg: 'User not found.' });
    }

    if (user.isVerified) {
      return res.status(400).json({ msg: 'User is already verified.' });
    }

    // Generate new OTP (valid for 2 mins)
    const otp = Math.floor(100000 + Math.random() * 900000).toString();
    user.otp = otp;
    user.otpExpires = Date.now() + 2 * 60 * 1000;
    await user.save();

    // Send email
    const mailOptions = {
      from: process.env.EMAIL_USER || 'campusskillconnect.csk@gmail.com',
      to: collegeEmail,
      subject: 'Campus Skill Connect - Email Verification OTP (Resent)',
      html: `
        <div style="font-family: sans-serif; max-width: 500px; margin: auto; padding: 20px; border: 1px solid #e2e8f0; border-radius: 8px; background-color: #0f172a; color: #f8fafc;">
          <h2 style="color: #38bdf8; text-align: center;">Verify Your College Email</h2>
          <p>Hello <strong>${user.fullName}</strong>,</p>
          <p>You requested a new registration One-Time Password (OTP). Please use this code to complete your registration:</p>
          <div style="background-color: rgba(56, 189, 248, 0.1); border: 1px dashed #38bdf8; border-radius: 6px; padding: 15px; font-size: 24px; font-weight: bold; text-align: center; letter-spacing: 4px; color: #38bdf8; margin: 20px 0;">
            ${otp}
          </div>
          <p style="color: #f87171; font-size: 0.9rem; text-align: center;"><strong>Warning:</strong> This OTP is valid for exactly 2 minutes.</p>
          <hr style="border: none; border-top: 1px solid rgba(255, 255, 255, 0.1); margin: 20px 0;" />
          <p style="font-size: 0.8rem; color: #94a3b8; text-align: center;">If you did not request this, you can ignore this email.</p>
        </div>
      `
    };

    await transporter.sendMail(mailOptions);
    console.log(`[DEBUG] Resent registration OTP email to ${collegeEmail}`);
    res.json({ msg: 'A new OTP has been sent to your college email.' });
  } catch (err) {
    console.error(err.message);
    res.status(500).send('Server Error');
  }
});

// @route   POST api/auth/forgot-password-otp
// @desc    Generate password reset OTP and email it
// @access  Public
router.post('/forgot-password-otp', async (req, res) => {
  try {
    const { collegeEmail } = req.body;
    if (!collegeEmail) {
      return res.status(400).json({ msg: 'Please provide your college email ID.' });
    }

    let user = await User.findOne({ collegeEmail });
    if (!user) {
      return res.status(400).json({ msg: 'No account registered with this email.' });
    }

    if (!user.isVerified) {
      return res.status(400).json({ msg: 'This account email has not been verified yet.' });
    }

    // Generate 6-digit reset OTP (valid for 2 mins)
    const resetOtp = Math.floor(100000 + Math.random() * 900000).toString();
    user.resetOtp = resetOtp;
    user.resetOtpExpires = Date.now() + 2 * 60 * 1000;
    await user.save();

    // Send email
    const mailOptions = {
      from: process.env.EMAIL_USER || 'campusskillconnect.csk@gmail.com',
      to: collegeEmail,
      subject: 'Campus Skill Connect - Password Reset Recovery OTP',
      html: `
        <div style="font-family: sans-serif; max-width: 500px; margin: auto; padding: 20px; border: 1px solid #e2e8f0; border-radius: 8px; background-color: #0f172a; color: #f8fafc;">
          <h2 style="color: #f87171; text-align: center;">Password Recovery</h2>
          <p>Hello <strong>${user.fullName}</strong>,</p>
          <p>You requested to reset your password. Please use the following 6-digit One-Time Password (OTP) to recover your account:</p>
          <div style="background-color: rgba(248, 113, 113, 0.1); border: 1px dashed #f87171; border-radius: 6px; padding: 15px; font-size: 24px; font-weight: bold; text-align: center; letter-spacing: 4px; color: #f87171; margin: 20px 0;">
            ${resetOtp}
          </div>
          <p style="color: #f87171; font-size: 0.9rem; text-align: center;"><strong>Warning:</strong> This recovery OTP is valid for exactly 2 minutes.</p>
          <hr style="border: none; border-top: 1px solid rgba(255, 255, 255, 0.1); margin: 20px 0;" />
          <p style="font-size: 0.8rem; color: #94a3b8; text-align: center;">If you did not request this, please secure your account immediately.</p>
        </div>
      `
    };

    await transporter.sendMail(mailOptions);
    console.log(`[DEBUG] Password recovery OTP email sent to ${collegeEmail}`);
    res.json({ msg: 'Password recovery OTP has been sent to your college email ID.' });
  } catch (err) {
    console.error(err.message);
    res.status(500).send('Server Error');
  }
});

// @route   POST api/auth/verify-reset-otp
// @desc    Verify password recovery OTP
// @access  Public
router.post('/verify-reset-otp', async (req, res) => {
  try {
    const { collegeEmail, otp } = req.body;
    if (!collegeEmail || !otp) {
      return res.status(400).json({ msg: 'Please provide email and OTP code.' });
    }

    let user = await User.findOne({ collegeEmail });
    if (!user) {
      return res.status(400).json({ msg: 'User not found.' });
    }

    if (!user.isVerified) {
      return res.status(400).json({ msg: 'Account email has not been verified.' });
    }

    if (!user.resetOtp || user.resetOtp !== otp) {
      return res.status(400).json({ msg: 'Invalid recovery OTP code.' });
    }

    if (new Date() > user.resetOtpExpires) {
      return res.status(400).json({ msg: 'Recovery OTP has expired. Please request a new one.' });
    }

    res.json({ msg: 'OTP verified successfully.' });
  } catch (err) {
    console.error(err.message);
    res.status(500).send('Server Error');
  }
});

// @route   POST api/auth/reset-password
// @desc    Verify reset OTP and change user password
// @access  Public
router.post('/reset-password', async (req, res) => {
  try {
    const { collegeEmail, otp, newPassword } = req.body;
    if (!collegeEmail || !otp || !newPassword) {
      return res.status(400).json({ msg: 'Please enter all fields.' });
    }

    // Password validation: 8 to 16 characters, at least one letter and one number
    const passwordRegex = /^(?=.*[a-zA-Z])(?=.*\d)[A-Za-z\d@$!%*#?&]{8,16}$/;
    if (!passwordRegex.test(newPassword)) {
      return res.status(400).json({ msg: 'Password must be 8 to 16 characters long and include at least one letter and one number.' });
    }

    let user = await User.findOne({ collegeEmail });
    if (!user) {
      return res.status(400).json({ msg: 'User not found.' });
    }

    if (!user.isVerified) {
      return res.status(400).json({ msg: 'Account email has not been verified.' });
    }

    if (!user.resetOtp || user.resetOtp !== otp) {
      return res.status(400).json({ msg: 'Invalid recovery OTP code.' });
    }

    if (new Date() > user.resetOtpExpires) {
      return res.status(400).json({ msg: 'Recovery OTP has expired. Please request a new one.' });
    }

    // OTP verified! Change password
    const salt = await bcrypt.genSalt(10);
    user.password = await bcrypt.hash(newPassword, salt);
    user.resetOtp = undefined;
    user.resetOtpExpires = undefined;
    await user.save();

    console.log(`[DEBUG] Password reset successfully for ${collegeEmail}`);
    res.json({ msg: 'Your password has been successfully reset. You can now login with your new password.' });
  } catch (err) {
    console.error(err.message);
    res.status(500).send('Server Error');
  }
});

// @route   GET api/auth/me
// @desc    Get current user profile
// @access  Private
router.get('/me', auth, async (req, res) => {
  try {
    const user = await User.findById(req.user.id).select('-password');
    res.json(user);
  } catch (err) {
    console.error(err.message);
    res.status(500).send('Server Error');
  }
});

module.exports = router;
