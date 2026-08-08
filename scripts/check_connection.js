const mongoose = require('mongoose');
const dotenv = require('dotenv');
const path = require('path');
const dns = require('dns');

// Force using system DNS to resolve potential Atlas SRV record lookup issues
dns.setServers(['8.8.8.8', '8.8.4.4']);

// Load environmental variables from backend/.env
dotenv.config({ path: path.join(__dirname, '..', '.env') });

const MONGO_URI = process.env.MONGO_URI;

async function checkConnection() {
    try {
        console.log("Database connection check initiated...");
        if (!MONGO_URI) {
            throw new Error("MONGO_URI is not defined in the backend/.env file!");
        }
        
        // Obfuscate username/password for output safety
        const safeUri = MONGO_URI.replace(/\/\/([^:]+):([^@]+)@/, '//***:***@');
        console.log("Connecting to:", safeUri);

        await mongoose.connect(MONGO_URI, {
            serverSelectionTimeoutMS: 5000,
            family: 4
        });

        console.log("\n==============================================");
        console.log("🎉 Connection Successful!");
        console.log(`Connected to Database: "${mongoose.connection.name}"`);
        console.log(`Host: ${mongoose.connection.host}`);
        
        // List collections
        const collections = await mongoose.connection.db.collections();
        console.log(`Found ${collections.length} collections:`);
        for (const col of collections) {
            const count = await col.countDocuments();
            console.log(` - ${col.collectionName}: ${count} documents`);
        }
        console.log("==============================================\n");
        
        await mongoose.disconnect();
        console.log("Disconnected from database safely.");
        process.exit(0);
    } catch (err) {
        console.error("\n❌ Database Connection Failed!");
        console.error("Error Name:", err.name);
        console.error("Error Message:", err.message);
        console.error("Full Error details:\n", err);
        process.exit(1);
    }
}

checkConnection();
