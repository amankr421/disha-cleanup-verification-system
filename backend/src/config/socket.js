let io;

const initSocket = (socketIO) => {
  io = socketIO;

  io.on('connection', (socket) => {
    console.log(`User connected: ${socket.id}`);

    // Join user's personal room for targeted notifications
    socket.on('join', (userId) => {
      socket.join(`user:${userId}`);
      console.log(`User ${userId} joined their room`);
    });

    // Join community room
    socket.on('joinCommunity', (communityId) => {
      socket.join(`community:${communityId}`);
    });

    socket.on('disconnect', () => {
      console.log(`User disconnected: ${socket.id}`);
    });
  });
};

const getIO = () => {
  if (!io) throw new Error('Socket.io not initialized');
  return io;
};

const emitToUser = (userId, event, data) => {
  if (io) io.to(`user:${userId}`).emit(event, data);
};

const emitToCommunity = (communityId, event, data) => {
  if (io) io.to(`community:${communityId}`).emit(event, data);
};

const emitGlobal = (event, data) => {
  if (io) io.emit(event, data);
};

module.exports = { initSocket, getIO, emitToUser, emitToCommunity, emitGlobal };
