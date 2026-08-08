const multer = require('multer');

// Store chat files in memory to upload them to Cloudinary
const storage = multer.memoryStorage();

const uploadChat = multer({ 
  storage: storage,
  limits: { fileSize: 10 * 1024 * 1024 } // 10MB limit
});

module.exports = uploadChat;
