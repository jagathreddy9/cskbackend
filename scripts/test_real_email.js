const transporter = require('../utils/email');

async function testGmailConnection() {
    console.log("Testing Nodemailer SMTP authentication...");
    try {
        // Verify transporter credentials
        await transporter.verify();
        console.log("✅ SMTP credentials are valid and connected successfully to Gmail server!");

        // Send a test email to itself
        console.log("Sending a test email to campusskillconnect.csk@gmail.com...");
        const info = await transporter.sendMail({
            from: 'campusskillconnect.csk@gmail.com',
            to: 'campusskillconnect.csk@gmail.com',
            subject: 'Campus Skill Connect - SMTP Test',
            text: 'This is a test email to verify SMTP configuration.'
        });
        console.log("✅ Email sent successfully! Message ID:", info.messageId);
        process.exit(0);
    } catch (err) {
        console.error("❌ SMTP Verification/Sending failed:");
        console.error(err.stack || err.message || err);
        process.exit(1);
    }
}

testGmailConnection();
