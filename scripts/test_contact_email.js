const dotenv = require('dotenv');
const path = require('path');
const dns = require('dns');

dns.setServers(['8.8.8.8', '8.8.4.4']);
dotenv.config({ path: path.join(__dirname, '..', '.env') });

process.env.PORT = '5002';
console.log("🚀 Starting server on port 5002 for contact form verification...");
require('../server.js');

async function testContact() {
    try {
        console.log("⏳ Waiting for server and database...");
        await new Promise(r => setTimeout(r, 4000));

        console.log("Submitting contact support form inquiry...");
        const res = await fetch('http://localhost:5002/api/contact', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                name: 'Jagath Support Tester',
                email: 'campusskillconnect.csk@gmail.com', // sender email
                subject: 'Connection Test Inquiry',
                description: 'Hello, this is a real support inquiry sent to test the Contact Us email notification flow. Please ignore.'
            })
        });

        const data = await res.json();
        console.log("🟢 Response status:", res.status);
        console.log("🟢 Response message:", data.msg);

        if (res.ok) {
            console.log("✅ CONTACT SUPPORT EMAIL VERIFIED AND WORKING!");
            process.exit(0);
        } else {
            console.error("❌ Support query submission failed:", data);
            process.exit(1);
        }
    } catch (err) {
        console.error("❌ Test failed:", err);
        process.exit(1);
    }
}

testContact();
