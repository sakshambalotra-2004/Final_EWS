const jwt            = require('jsonwebtoken');
const User           = require('./models/User');
const ChatSession    = require('./models/ChatSession');
const SessionRequest = require('./models/SessionRequest');

function initSocket(httpServer) {
  const { Server } = require('socket.io');

  const io = new Server(httpServer, {
    cors: {
      origin:      ['http://localhost:3000', 'http://localhost:5173'],
      methods:     ['GET', 'POST'],
      credentials: true
    }
  });

  // JWT auth middleware
  io.use(async (socket, next) => {
    try {
      const token = socket.handshake.auth?.token;
      if (!token) return next(new Error('No token provided'));
      const decoded = jwt.verify(token, process.env.JWT_SECRET);
      const user    = await User.findById(decoded.id);
      if (!user) return next(new Error('User not found'));
      socket.user = user;
      next();
    } catch (err) {
      next(new Error('Invalid token'));
    }
  });

  io.on('connection', (socket) => {
    console.log(`🔌 Connected: ${socket.user.name} (${socket.user.role})`);

    // ── Join chat room ────────────────────────────────────────────────
    socket.on('join_session', async ({ session_id }) => {
      try {
        const session = await ChatSession.findById(session_id);
        if (!session) return socket.emit('error', { message: 'Session not found' });

        const isCounselor = socket.user.role === 'counselor' &&
                            String(session.counselor_id) === String(socket.user._id);
        const isStudent   = socket.user.role === 'student' &&
                            socket.user.student_id === session.student_id;

        if (!isCounselor && !isStudent)
          return socket.emit('error', { message: 'Not authorized for this session' });

        socket.join(session_id);
        console.log(`${socket.user.name} joined room ${session_id}`);

        // Update join flags
        if (isCounselor && !session.counselor_joined) {
          session.counselor_joined = true;
        }
        if (isStudent && !session.student_joined) {
          session.student_joined = true;
        }

        // Activate when both are present
        if (session.counselor_joined && session.student_joined && session.status === 'waiting') {
          session.status = 'active';
          await session.save();
          io.to(session_id).emit('session_active', {
            message:    'Both participants have joined. Session is now live.',
            session_id: session._id,
            status:     'active'
          });
        } else {
          await session.save();
        }

        // Send current state to joining user
        socket.emit('session_joined', {
          session_id:  session._id,
          status:      session.status,
          messages:    session.messages,
          student_id:  session.student_id,
          waiting_for: !session.counselor_joined ? 'counselor' : !session.student_joined ? 'student' : null
        });

        // Notify the other person that someone joined
        socket.to(session_id).emit('participant_joined', {
          name: socket.user.name,
          role: socket.user.role
        });

      } catch (err) {
        console.error('join_session error:', err.message);
        socket.emit('error', { message: err.message });
      }
    });

    // ── Send message ──────────────────────────────────────────────────
    socket.on('send_message', async ({ session_id, message }) => {
      try {
        if (!message?.trim()) return;

        const session = await ChatSession.findById(session_id);
        if (!session)                   return socket.emit('error', { message: 'Session not found' });
        if (session.status === 'ended') return socket.emit('error', { message: 'Session has ended' });
        if (session.status === 'waiting') return socket.emit('error', { message: 'Waiting for other participant to join' });

        const isCounselor = socket.user.role === 'counselor' &&
                            String(session.counselor_id) === String(socket.user._id);
        const isStudent   = socket.user.role === 'student' &&
                            socket.user.student_id === session.student_id;
        if (!isCounselor && !isStudent)
          return socket.emit('error', { message: 'Not authorized' });

        const newMessage = {
          sender_id:   socket.user._id,
          sender_name: socket.user.name,
          sender_role: socket.user.role,
          message:     message.trim(),
          timestamp:   new Date()
        };
        session.messages.push(newMessage);
        await session.save();

        io.to(session_id).emit('new_message', newMessage);
      } catch (err) {
        console.error('send_message error:', err.message);
        socket.emit('error', { message: err.message });
      }
    });

    // ── Typing indicators ─────────────────────────────────────────────
    socket.on('typing',      ({ session_id }) => socket.to(session_id).emit('user_typing',      { name: socket.user.name, role: socket.user.role }));
    socket.on('stop_typing', ({ session_id }) => socket.to(session_id).emit('user_stop_typing'));

    socket.on('disconnect', () => console.log(`🔌 Disconnected: ${socket.user.name}`));
  });

  console.log('✅ Socket.io initialized');
  return io;
}

module.exports = initSocket;