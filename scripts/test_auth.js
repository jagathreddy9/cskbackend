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

console.log("🚀 Starting backend server on test port 5001...");
// Require server to start it up
require('../server.js');

const User = require('../models/User');

async function runTests() {
    const uniqueId = Date.now();
    const testUser = {
        role: 'Learner',
        fullName: 'Automated Test User',
        collegeEmail: `testuser_${uniqueId}@mits.ac.in`,
        personalEmail: `testpersonal_${uniqueId}@gmail.com`,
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

        console.log("\n=================== TEST 1: REGISTRATION ===================");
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
        console.log("🟢 Received JWT Token:", registerData.token ? "✔️ YES (Present)" : "❌ NO");
        console.log("🟢 User Details Received:", JSON.stringify(registerData.user, null, 2));
        
        if (!registerData.token) {
            throw new Error("Registration response did not return a token!");
        }
        if (registerData.user.collegeName !== 'MITS') {
            throw new Error(`Expected collegeName to be auto-extracted as "MITS" but got "${registerData.user.collegeName}"`);
        }

        console.log("✅ Registration Test Passed Successfully!");

        console.log("\n=================== TEST 2: LOGIN ===================");
        const loginPayload = {
            collegeEmail: testUser.collegeEmail,
            password: testUser.password,
            role: testUser.role
        };
        console.log(`Sending login request for: ${loginPayload.collegeEmail}`);

        const loginResponse = await fetch('http://localhost:5001/api/auth/login', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(loginPayload)
        });

        const loginData = await loginResponse.json();

        if (!loginResponse.ok) {
            throw new Error(`Login failed: ${JSON.stringify(loginData)}`);
        }

        console.log("🟢 Login Response Status:", loginResponse.status);
        console.log("🟢 Received JWT Token:", loginData.token ? "✔️ YES (Present)" : "❌ NO");
        console.log("🟢 User Details Received:", JSON.stringify(loginData.user, null, 2));

        if (!loginData.token) {
            throw new Error("Login response did not return a token!");
        }
        console.log("✅ Login Test Passed Successfully!");

        console.log("\n=================== TEST 3: PROFILE (/api/auth/me) ===================");
        console.log("Sending fetch profile request with JWT token...");

        const meResponse = await fetch('http://localhost:5001/api/auth/me', {
            method: 'GET',
            headers: { 
                'Authorization': `Bearer ${loginData.token}`,
                'Content-Type': 'application/json' 
            }
        });

        const meData = await meResponse.json();

        if (!meResponse.ok) {
            throw new Error(`Profile fetch failed: ${JSON.stringify(meData)}`);
        }

        console.log("🟢 Profile Response Status:", meResponse.status);
        console.log("🟢 Fetched Full User Name:", meData.fullName);
        console.log("🟢 Fetched Role:", meData.role);
        console.log("🟢 Fetched Email:", meData.collegeEmail);
        console.log("✅ Profile Fetch Test Passed Successfully!");

    } catch (error) {
        console.error("\n❌ Test Suite Failed with Error:");
        console.error(error.message || error);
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
        // If mongoose is connected, delete the user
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

// Start executing tests after a tiny delay to allow require('../server.js') calls to bootstrap
setTimeout(runTests, 100);
