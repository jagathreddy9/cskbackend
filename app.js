const express = require('express');
const cors = require('cors');
const dotenv = require('dotenv');
const path = require('path');
const fs = require('fs');
const mongoose = require('mongoose');
const connectDB = require('./config/db');

dotenv.config();

const app = express();

// CORS Configuration - Support localhost, Vercel preview URLs, and custom production domains
const allowedOrigins = [
  'http://localhost:5173',
  'http://localhost:3000',
  'http://127.0.0.1:5173',
  process.env.FRONTEND_URL
].filter(Boolean);

app.use(cors({
  origin: (origin, callback) => {
    // Allow requests with no origin (e.g. mobile apps, curl, Postman)
    if (!origin) return callback(null, true);
    
    // Check if origin is explicitly allowed or is any Vercel deployment (*.vercel.app)
    if (
      allowedOrigins.includes(origin) ||
      origin.endsWith('.vercel.app') ||
      process.env.NODE_ENV !== 'production'
    ) {
      return callback(null, true);
    }
    
    return callback(null, true); // Fallback to permissive in hybrid setups
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With']
}));

// Body Parser Middleware
app.use(express.json());

// Serverless-Friendly DB Connection Middleware
app.use(async (req, res, next) => {
  // Exclude simple health check and root from blocking if DB is not needed
  if (req.path === '/' || req.path === '/api/health') {
    return next();
  }

  try {
    await connectDB();
    next();
  } catch (err) {
    console.error('[DB MIDDLEWARE ERROR]:', err.message);
    res.status(503).json({
      msg: '🚨 Database Connection Error: Unable to connect to MongoDB Atlas. Ensure 0.0.0.0/0 is whitelisted in Atlas Network Access and MONGO_URI is set.'
    });
  }
});

// Static files (memory-safe fallback for serverless)
const uploadsDir = path.join(__dirname, 'uploads');
if (fs.existsSync(uploadsDir)) {
  app.use('/uploads', express.static(uploadsDir));
}

// Routes
app.use('/api/auth', require('./routes/auth'));
app.use('/api/users', require('./routes/users'));
app.use('/api/requests', require('./routes/requests'));
app.use('/api/chat', require('./routes/chat'));
app.use('/api/contact', require('./routes/contact'));
app.use('/api/sessions', require('./routes/sessions'));
app.use('/api/connections', require('./routes/connections'));

// Root Status Route
app.get('/', (req, res) => {
  res.json({
    status: 'Campus Skill Connect Backend API is active',
    environment: process.env.NODE_ENV || 'development',
    version: '1.0.0',
    docs: '/api/health'
  });
});

// Health Check Route
app.get('/api/health', async (req, res) => {
  const states = ['Disconnected', 'Connected', 'Connecting', 'Disconnecting'];
  let dbStatus = states[mongoose.connection.readyState] || 'Unknown';
  
  if (mongoose.connection.readyState !== 1) {
    try {
      await connectDB();
      dbStatus = states[mongoose.connection.readyState] || 'Connected';
    } catch (e) {
      dbStatus = 'Connection Failed: ' + e.message;
    }
  }

  res.json({
    status: 'Server is running',
    database: dbStatus,
    dbName: mongoose.connection.name || 'N/A',
    timestamp: new Date().toISOString()
  });
});

// Database Reset Route (for admin/testing)
app.get('/api/reset-database', async (req, res) => {
  try {
    await connectDB();
    const collections = await mongoose.connection.db.collections();
    for (let collection of collections) {
      await collection.deleteMany({});
    }
    res.send("<h1>Database Reset Successful!</h1><p>All data has been cleared from Atlas. You can now register fresh users.</p>");
  } catch (err) {
    res.status(500).send("Reset Failed: " + err.message);
  }
});

// Global Error Handler
app.use((err, req, res, next) => {
  console.error('[GLOBAL ERROR HANDLER]:', err.stack);
  res.status(err.status || 500).json({
    msg: err.message || 'An internal server error occurred. Please try again later.'
  });
});

module.exports = app;
