const mongoose = require('mongoose');
const dotenv = require('dotenv');
const path = require('path');
const dns = require('dns');

// Force using system DNS to resolve potential Atlas SRV record lookup issues
dns.setServers(['8.8.8.8', '8.8.4.4']);

// Load env before starting server
dotenv.config({ path: path.join(__dirname, '..', '.env') });

// Set custom test port and disable server console logs to keep output clean
process.env.PORT = '5001';

// MOCK EMAIL TRANSPORTER to avoid external SMTP dependencies and prevent failure on Google Auth blocks
const transporter = require('../utils/email');
transporter.sendMail = async (options) => {
    console.log(`✉️ [MOCK EMAIL] Intercepted sendMail to: ${options.to}`);
    return { messageId: 'mock-message-id' };
};

console.log("🚀 Starting backend server on test port 5001...");
require('../server.js');

const User = require('../models/User');

async function runTests() {
    const uniqueId = Date.now();
    const testUser = {
        role: 'Learner',
        fullName: 'Automated OTP Test User',
        collegeEmail: `otp_test_${uniqueId}@mits.ac.in`,
        personalEmail: `otp_personal_${uniqueId}@gmail.com`,
        password: 'SecurePass123',
        phone: `9${String(uniqueId).slice(-9)}`, // Create a valid 10-digit number
        gender: 'Male',
        age: 21,
        pursuingYear: '3rd Year',
        course: 'Computer Science',
        skills: ['JavaScript', 'MongoDB']
    };

    try {
        console.log("⏳ Waiting for server and database to be ready...");
        let isReady = false;
        for (let i = 0; i < 15; i++) {
            try {
                const response = await fetch('http://localhost:5001/api/health');
                if (response.ok) {
                    const health = await response.json();
                    if (health.database === 'Connected') {
                        isReady = true;
                        console.log(`✅ Server is ready. Connected to database: "${health.dbName}"`);
                        break;
                    }
                }
            } catch (err) {
                // Server is not up yet, ignore error and retry
            }
            await new Promise(r => setTimeout(r, 1000));
        }

        if (!isReady) {
            throw new Error("Timeout waiting for server/database connection to become active.");
        }

        console.log("\n=================== TEST 1: REGISTER UNVERIFIED USER ===================");
        console.log(`Sending registration request for: ${testUser.collegeEmail}`);
        
        const registerResponse = await fetch('http://localhost:5001/api/auth/register', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(testUser)
        });

        const registerData = await registerResponse.json();
        
        if (!registerResponse.ok) {
            throw new Error(`Registration failed: ${JSON.stringify(registerData)}`);
        }

        console.log("🟢 Registration Response Status:", registerResponse.status);
        console.log("🟢 Registration Response Msg:", registerData.msg);
        console.log("🟢 Token returned? (Should be undefined):", registerData.token ? "✔️ YES (Unexpected)" : "❌ NO");

        if (registerData.token) {
            throw new Error("Unverified user registration returned a JWT token directly!");
        }

        // Check user is saved as isVerified: false in MongoDB
        const dbUser = await User.findOne({ collegeEmail: testUser.collegeEmail });
        if (!dbUser) {
            throw new Error("User was not found in database after registration!");
        }
        console.log(`🟢 User.isVerified in DB: ${dbUser.isVerified}`);
        if (dbUser.isVerified !== false) {
            throw new Error("User was registered with isVerified = true, but should be false.");
        }
        if (!dbUser.otp || !dbUser.otpExpires) {
            throw new Error("OTP code or OTP expiration not set in DB.");
        }

        // Validate expiration time (Exactly 2 minutes - allowing 5 seconds difference for code execution lag)
        const expiryDiff = dbUser.otpExpires.getTime() - Date.now();
        console.log(`🟢 OTP Expires in: ${Math.round(expiryDiff / 1000)} seconds.`);
        if (Math.abs(expiryDiff - 2 * 60 * 1000) > 5000) {
            throw new Error(`OTP expiry difference is ${expiryDiff}ms, expected exactly 2 minutes (120,000ms).`);
        }
        console.log("✅ Registration test passed: User is unverified and 2-minute OTP is generated.");

        console.log("\n=================== TEST 2: LOGIN UNVERIFIED ACCOUNT (SHOULD FAIL) ===================");
        const loginPayload = {
            collegeEmail: testUser.collegeEmail,
            password: testUser.password,
            role: testUser.role
        };
        const loginFailResponse = await fetch('http://localhost:5001/api/auth/login', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(loginPayload)
        });

        const loginFailData = await loginFailResponse.json();
        console.log("🟢 Login Response Status:", loginFailResponse.status);
        console.log("🟢 Login Response Msg:", loginFailData.msg);
        
        if (loginFailResponse.status !== 400 || loginFailData.msg !== 'Please verify your college email ID first.') {
            throw new Error(`Expected login to fail with 400 and unverified message, but got status ${loginFailResponse.status}: ${JSON.stringify(loginFailData)}`);
        }
        console.log("✅ Login blocked successfully for unverified account!");

        console.log("\n=================== TEST 3: VERIFY OTP WITH INVALID CODE ===================");
        const verifyFailResponse = await fetch('http://localhost:5001/api/auth/verify-otp', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                collegeEmail: testUser.collegeEmail,
                otp: '000000'
            })
        });
        const verifyFailData = await verifyFailResponse.json();
        console.log("🟢 Verify Invalid OTP Msg:", verifyFailData.msg);
        if (verifyFailResponse.status !== 400 || verifyFailData.msg !== 'Invalid verification OTP code.') {
            throw new Error(`Expected OTP verification to fail with invalid code, but got: ${JSON.stringify(verifyFailData)}`);
        }
        console.log("✅ Invalid OTP blocked successfully!");

        console.log("\n=================== TEST 4: VERIFY OTP WITH VALID CODE ===================");
        const dbUserForOtp = await User.findOne({ collegeEmail: testUser.collegeEmail });
        const correctOtp = dbUserForOtp.otp;
        console.log(`Retrieved OTP from DB: ${correctOtp}`);

        const verifyResponse = await fetch('http://localhost:5001/api/auth/verify-otp', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                collegeEmail: testUser.collegeEmail,
                otp: correctOtp
            })
        });

        const verifyData = await verifyResponse.json();
        if (!verifyResponse.ok) {
            throw new Error(`Expected OTP verification to pass, but failed: ${JSON.stringify(verifyData)}`);
        }
        console.log("🟢 Verify Response status:", verifyResponse.status);
        console.log("🟢 Token received:", verifyData.token ? "✔️ YES" : "❌ NO");
        if (!verifyData.token) {
            throw new Error("OTP verification did not return JWT token!");
        }

        const dbUserAfterVerify = await User.findOne({ collegeEmail: testUser.collegeEmail });
        console.log(`🟢 After verification, user.isVerified in DB: ${dbUserAfterVerify.isVerified}`);
        if (dbUserAfterVerify.isVerified !== true) {
            throw new Error("Expected isVerified to be true in database!");
        }
        if (dbUserAfterVerify.otp !== undefined || dbUserAfterVerify.otpExpires !== undefined) {
            throw new Error("Expected OTP fields to be cleared in DB after successful verification!");
        }
        console.log("✅ OTP Verified successfully!");

        console.log("\n=================== TEST 5: LOGIN AFTER VERIFICATION (SHOULD PASS) ===================");
        const loginResponse = await fetch('http://localhost:5001/api/auth/login', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(loginPayload)
        });

        const loginData = await loginResponse.json();
        if (!loginResponse.ok) {
            throw new Error(`Expected login to succeed, but failed: ${JSON.stringify(loginData)}`);
        }
        console.log("🟢 Login Success Status:", loginResponse.status);
        console.log("🟢 Token received:", loginData.token ? "✔️ YES" : "❌ NO");
        console.log("✅ Login succeeded!");

        console.log("\n=================== TEST 6: FORGOT PASSWORD FLOW ===================");
        console.log(`Triggering forgot password OTP for: ${testUser.collegeEmail}`);
        const forgotResponse = await fetch('http://localhost:5001/api/auth/forgot-password-otp', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ collegeEmail: testUser.collegeEmail })
        });
        const forgotData = await forgotResponse.json();
        if (!forgotResponse.ok) {
            throw new Error(`Forgot password trigger failed: ${JSON.stringify(forgotData)}`);
        }
        console.log("🟢 Forgot Password response msg:", forgotData.msg);

        // Fetch recovery OTP from database
        const dbUserAfterForgot = await User.findOne({ collegeEmail: testUser.collegeEmail });
        const resetOtp = dbUserAfterForgot.resetOtp;
        console.log(`Retrieved Reset OTP from DB: ${resetOtp}`);
        if (!resetOtp || !dbUserAfterForgot.resetOtpExpires) {
            throw new Error("Expected resetOtp and resetOtpExpires to be populated in DB!");
        }

        // Verify recovery OTP with invalid code
        console.log("Verifying reset OTP with invalid OTP...");
        const verifyResetFailRes = await fetch('http://localhost:5001/api/auth/verify-reset-otp', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ collegeEmail: testUser.collegeEmail, otp: '999999' })
        });
        const verifyResetFailData = await verifyResetFailRes.json();
        console.log("🟢 Verify Reset with invalid OTP msg:", verifyResetFailData.msg);
        if (verifyResetFailRes.status !== 400 || verifyResetFailData.msg !== 'Invalid recovery OTP code.') {
            throw new Error(`Expected verify-reset-otp to fail with invalid code, but got: ${JSON.stringify(verifyResetFailData)}`);
        }
        console.log("✅ Invalid recovery OTP rejected successfully in verification endpoint!");

        // Verify recovery OTP with valid code
        console.log("Verifying reset OTP with valid OTP...");
        const verifyResetRes = await fetch('http://localhost:5001/api/auth/verify-reset-otp', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ collegeEmail: testUser.collegeEmail, otp: resetOtp })
        });
        const verifyResetData = await verifyResetRes.json();
        if (!verifyResetRes.ok) {
            throw new Error(`Expected verify-reset-otp to pass, but failed: ${JSON.stringify(verifyResetData)}`);
        }
        console.log("🟢 Verify Reset OTP success msg:", verifyResetData.msg);
        console.log("✅ Recovery OTP verified successfully in verification endpoint!");

        // Reset password with invalid OTP
        console.log("Submitting reset-password with invalid OTP...");
        const resetFailResponse = await fetch('http://localhost:5001/api/auth/reset-password', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                collegeEmail: testUser.collegeEmail,
                otp: '999999',
                newPassword: 'NewPassword123'
            })
        });
        const resetFailData = await resetFailResponse.json();
        console.log("🟢 Reset with invalid OTP msg:", resetFailData.msg);
        if (resetFailResponse.status !== 400 || resetFailData.msg !== 'Invalid recovery OTP code.') {
            throw new Error(`Expected reset to fail, but got status ${resetFailResponse.status}: ${JSON.stringify(resetFailData)}`);
        }
        console.log("✅ Invalid recovery OTP rejected successfully!");

        // Reset password with valid OTP
        console.log("Submitting reset-password with valid OTP...");
        const resetResponse = await fetch('http://localhost:5001/api/auth/reset-password', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                collegeEmail: testUser.collegeEmail,
                otp: resetOtp,
                newPassword: 'NewPassword123'
            })
        });
        const resetData = await resetResponse.json();
        if (!resetResponse.ok) {
            throw new Error(`Expected reset password to pass, but failed: ${JSON.stringify(resetData)}`);
        }
        console.log("🟢 Reset Password response msg:", resetData.msg);

        // Verify recovery OTP fields are cleared
        const dbUserAfterReset = await User.findOne({ collegeEmail: testUser.collegeEmail });
        if (dbUserAfterReset.resetOtp !== undefined || dbUserAfterReset.resetOtpExpires !== undefined) {
            throw new Error("Expected reset OTP fields to be cleared in DB after password reset!");
        }

        console.log("\n=================== TEST 7: LOGIN WITH NEW PASSWORD ===================");
        // Attempt login with OLD password (should fail)
        console.log("Attempting login with old password...");
        const oldLoginResponse = await fetch('http://localhost:5001/api/auth/login', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                collegeEmail: testUser.collegeEmail,
                password: testUser.password,
                role: testUser.role
            })
        });
        const oldLoginData = await oldLoginResponse.json();
        console.log("🟢 Old Password Login Status (Expected 400):", oldLoginResponse.status);
        if (oldLoginResponse.status !== 400) {
            throw new Error("Login with old password succeeded but should have failed!");
        }

        // Attempt login with NEW password (should succeed)
        console.log("Attempting login with new password...");
        const newLoginResponse = await fetch('http://localhost:5001/api/auth/login', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                collegeEmail: testUser.collegeEmail,
                password: 'NewPassword123',
                role: testUser.role
            })
        });
        const newLoginData = await newLoginResponse.json();
        if (!newLoginResponse.ok) {
            throw new Error(`Expected login with new password to succeed, but failed: ${JSON.stringify(newLoginData)}`);
        }
        console.log("🟢 New Password Login Status (Expected 200):", newLoginResponse.status);
        console.log("🟢 Token received:", newLoginData.token ? "✔️ YES" : "❌ NO");
        console.log("✅ Password reset flow verified successfully!");

        console.log("\n🎉 ALL OTP AND PASSWORD RESET INTEGRATION TESTS PASSED!");
    } catch (error) {
        console.error("\n❌ Test Suite Failed with Error:");
        console.error(error.stack || error.message || error);
        await cleanupUser(testUser.collegeEmail);
        process.exit(1);
    }

    // Clean up database after test
    await cleanupUser(testUser.collegeEmail);
    process.exit(0);
}

async function cleanupUser(email) {
    console.log("\n=================== CLEANUP ===================");
    try {
        console.log(`Cleaning up test user: ${email}`);
        if (mongoose.connection.readyState === 1) {
            const result = await User.deleteOne({ collegeEmail: email });
            console.log(`🗑️ Successfully deleted test user:`, result);
        } else {
            console.log("⚠️ Mongoose not connected, attempting re-connection to cleanup...");
            await mongoose.connect(process.env.MONGO_URI);
            const result = await User.deleteOne({ collegeEmail: email });
            console.log(`🗑️ Successfully deleted test user after re-connection:`, result);
        }
    } catch (cleanupErr) {
        console.error("❌ Cleanup failed:", cleanupErr.message);
    }
}

// Start execution
setTimeout(runTests, 100);
