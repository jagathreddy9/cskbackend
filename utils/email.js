const nodemailer = require('nodemailer');
require('dotenv').config();

const transporter = nodemailer.createTransport({
  service: 'gmail',
  auth: {
    user: process.env.EMAIL_USER || 'campusskillconnect.csk@gmail.com',
    pass: process.env.EMAIL_PASS || 'csk@1234'
  }
});

module.exports = transporter;
