const express = require('express');
const router = express.Router();
const transporter = require('../utils/email');

// @route   POST api/contact
// @desc    Send contact us email to the project email address
// @access  Public
router.post('/', async (req, res) => {
  try {
    const { name, email, subject, description } = req.body;

    if (!name || !email || !description) {
      return res.status(400).json({ msg: 'Please provide name, email, and description' });
    }

    const projectEmail = process.env.EMAIL_USER || 'campusskillconnect.csk@gmail.com';

    // Email Options
    const mailOptions = {
      from: `"Campus Skill Connect Support" <${projectEmail}>`,
      to: projectEmail,
      replyTo: email,
      subject: `Campus Skill Connect Support: ${subject || 'New Inquiry'} - ${name}`,
      html: `
        <div style="font-family: sans-serif; max-width: 600px; margin: auto; padding: 20px; border: 1px solid #e2e8f0; border-radius: 8px; background-color: #0f172a; color: #f8fafc;">
          <h2 style="color: #38bdf8; text-align: center; border-bottom: 1px solid rgba(255, 255, 255, 0.1); padding-bottom: 10px;">New Support Inquiry</h2>
          
          <table style="width: 100%; margin: 20px 0; border-collapse: collapse;">
            <tr>
              <td style="padding: 8px 0; color: #94a3b8; font-weight: bold; width: 120px;">Sender Name:</td>
              <td style="padding: 8px 0; color: #f8fafc;">${name}</td>
            </tr>
            <tr>
              <td style="padding: 8px 0; color: #94a3b8; font-weight: bold;">Sender Email:</td>
              <td style="padding: 8px 0; color: #38bdf8;"><a href="mailto:${email}" style="color: #38bdf8; text-decoration: none;">${email}</a></td>
            </tr>
            <tr>
              <td style="padding: 8px 0; color: #94a3b8; font-weight: bold;">Subject:</td>
              <td style="padding: 8px 0; color: #f8fafc;">${subject || 'Support Request'}</td>
            </tr>
          </table>

          <div style="background-color: rgba(255, 255, 255, 0.05); border-left: 4px solid #38bdf8; border-radius: 4px; padding: 15px; margin: 20px 0; color: #e2e8f0; line-height: 1.6;">
            <strong>Description / Message:</strong><br/>
            <p style="white-space: pre-wrap; margin-top: 10px;">${description}</p>
          </div>

          <hr style="border: none; border-top: 1px solid rgba(255, 255, 255, 0.1); margin: 20px 0;" />
          <p style="font-size: 0.8rem; color: #94a3b8; text-align: center;">You can reply directly to this email to contact the sender.</p>
        </div>
      `
    };

    await transporter.sendMail(mailOptions);
    console.log(`[DEBUG] Contact form email sent successfully to ${projectEmail}`);

    res.json({ msg: 'Thank you for reaching out! Your query has been successfully sent to support.' });
  } catch (err) {
    console.error('Contact submit error:', err.message);
    res.status(500).json({ msg: 'Server Error: Failed to send query. Please try again later.' });
  }
});

module.exports = router;
