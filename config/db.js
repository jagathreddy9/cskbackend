const mongoose = require('mongoose');
const dns = require('dns');

// Fix for ECONNREFUSED issues with MongoDB Atlas SRV records in some environments
dns.setServers(['8.8.8.8', '8.8.4.4']);

/**
 * Global is used here to maintain a cached connection across hot reloads
 * in development and serverless function executions on Vercel.
 */
let cached = global.mongoose;

if (!cached) {
  cached = global.mongoose = { conn: null, promise: null };
}

async function connectDB() {
  if (cached.conn && mongoose.connection.readyState === 1) {
    return cached.conn;
  }

  if (!cached.promise) {
    const uri = process.env.MONGO_URI;
    if (!uri) {
      throw new Error('Please define the MONGO_URI environment variable inside .env or Vercel settings');
    }

    const opts = {
      serverSelectionTimeoutMS: 5000,
      heartbeatFrequencyMS: 2000,
      retryWrites: true,
      bufferCommands: false // Disable buffering so errors are immediate rather than hanging
    };

    console.log('[DATABASE] Connecting to MongoDB...');
    cached.promise = mongoose.connect(uri, opts).then((mongooseInstance) => {
      console.log('[DATABASE] MongoDB connected successfully to cluster:', mongooseInstance.connection.name);
      return mongooseInstance;
    }).catch((err) => {
      console.error('[DATABASE] MongoDB connection error:', err.message);
      cached.promise = null;
      throw err;
    });
  }

  try {
    cached.conn = await cached.promise;
  } catch (e) {
    cached.promise = null;
    throw e;
  }

  return cached.conn;
}

module.exports = connectDB;
