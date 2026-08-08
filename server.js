const http = require('http');
const { Server } = require('socket.io');
const app = require('./app');
const connectDB = require('./config/db');

const server = http.createServer(app);

// Socket.io for Real-Time Chat (Active during local and persistent server runs)
const io = new Server(server, {
  cors: {
    origin: '*',
    methods: ['GET', 'POST']
  }
});

io.on('connection', (socket) => {
  console.log('[SOCKET] New client connected:', socket.id);

  // User joins their personal room to receive messages
  socket.on('join', (userId) => {
    socket.join(userId);
    console.log(`[SOCKET] User ${userId} joined personal room`);
  });

  // Handle incoming messages
  socket.on('sendMessage', async (data) => {
    try {
      const Message = require('./models/Message');
      const { senderId, receiverId, content, messageType, fileUrl, fileName, fileType } = data;
      
      const msg = new Message({ 
        senderId, 
        receiverId, 
        content, 
        messageType: messageType || 'text',
        fileUrl, 
        fileName, 
        fileType 
      });
      await msg.save();
      
      const populatedMsg = await Message.findById(msg._id).populate('senderId receiverId', ['fullName', 'profilePhoto']);
      
      // Emit to receiver and sender
      io.to(receiverId).emit('receiveMessage', populatedMsg);
      io.to(senderId).emit('receiveMessage', populatedMsg);
    } catch (err) {
      console.error('[SOCKET] Socket message error:', err.message);
    }
  });

  // Mark message as read
  socket.on('markAsRead', async (data) => {
    try {
      const Message = require('./models/Message');
      const { messageId, senderId } = data;
      await Message.findByIdAndUpdate(messageId, { readStatus: true });
      // Notify the sender that the message was read
      io.to(senderId).emit('messageRead', { messageId });
    } catch (err) {
      console.error('[SOCKET] Socket markAsRead error:', err.message);
    }
  });

  socket.on('disconnect', () => {
    console.log('[SOCKET] Client disconnected:', socket.id);
  });
});

const PORT = process.env.PORT || 5000;

// Connect to DB immediately on local server start
connectDB().then(() => {
  server.listen(PORT, () => {
    console.log(`🚀 Server running on port ${PORT} [Mode: ${process.env.NODE_ENV || 'development'}]`);
    console.log(`📡 Local API Health: http://localhost:${PORT}/api/health`);
  });
}).catch((err) => {
  console.error('Failed to connect to DB on startup:', err.message);
  server.listen(PORT, () => {
    console.log(`🚀 Server running on port ${PORT} (Database pending connection)`);
  });
});

module.exports = { server, app, io };
