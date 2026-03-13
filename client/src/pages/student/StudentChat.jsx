import { useState, useEffect, useRef } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { io } from 'socket.io-client';
import Sidebar from '../../components/Sidebar';

const SOCKET_URL = 'http://localhost:5000';
const getToken   = () => localStorage.getItem('smart_ews_token');

export default function StudentChat() {
  const { session_id }            = useParams();
  const navigate                  = useNavigate();

  const [messages, setMessages]   = useState([]);
  const [input, setInput]         = useState('');
  const [status, setStatus]       = useState('waiting');
  const [typing, setTyping]       = useState(false);
  const [connected, setConnected] = useState(false);
  const [error, setError]         = useState('');

  const socketRef   = useRef(null);
  const bottomRef   = useRef(null);
  const typingTimer = useRef(null);

  useEffect(() => {
    const token = getToken();
    if (!token) { setError('No auth token found. Please log in again.'); return; }

    const socket = io(SOCKET_URL, {
      auth:                 { token },
      transports:           ['websocket', 'polling'],
      reconnectionDelay:    1000,
      reconnectionAttempts: 5
    });
    socketRef.current = socket;

    socket.on('connect', () => {
      setConnected(true);
      setError('');
      socket.emit('join_session', { session_id });
    });

    socket.on('connect_error', (err) => {
      console.error('Socket connect error:', err.message);
      setError(`Connection error: ${err.message}`);
      setConnected(false);
    });

    socket.on('disconnect',       ()  => setConnected(false));
    socket.on('session_joined',   ({ messages: m, status: s }) => { setMessages(m || []); setStatus(s); });
    socket.on('session_active',   ({ status: s }) => setStatus(s));
    socket.on('new_message',      (msg) => setMessages(prev => [...prev, msg]));
    socket.on('user_typing',      ({ role }) => { if (role !== 'student') setTyping(true); });
    socket.on('user_stop_typing', () => setTyping(false));
    socket.on('error',            ({ message }) => setError(message));

    return () => socket.disconnect();
  }, [session_id]);

  useEffect(() => { bottomRef.current?.scrollIntoView({ behavior: 'smooth' }); }, [messages, typing]);

  const sendMessage = () => {
    if (!input.trim() || status !== 'active') return;
    socketRef.current?.emit('send_message', { session_id, message: input.trim() });
    setInput('');
    socketRef.current?.emit('stop_typing', { session_id });
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendMessage(); }
  };

  const handleTyping = (e) => {
    setInput(e.target.value);
    socketRef.current?.emit('typing', { session_id });
    clearTimeout(typingTimer.current);
    typingTimer.current = setTimeout(() => socketRef.current?.emit('stop_typing', { session_id }), 1500);
  };

  const fmt = (ts) => new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

  return (
    <div className="app-layout">
      <Sidebar />
      <main className="main-content fade-in" style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden' }}>

        {/* Header */}
        <div className="page-header-row" style={{ flexShrink: 0, paddingBottom: 12, borderBottom: '1px solid var(--border)' }}>
          <div>
            <h2 style={{ margin: 0, fontSize: 18 }}>Counseling Session</h2>
            <p style={{ margin: 0, fontSize: 12, color: 'var(--text-muted)' }}>Chat with your academic counselor</p>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span style={{ fontSize: 12, color: connected ? 'var(--low)' : 'var(--high)', display: 'flex', alignItems: 'center', gap: 4 }}>
              <span style={{ width: 7, height: 7, borderRadius: '50%', background: connected ? 'var(--low)' : 'var(--high)', display: 'inline-block' }} />
              {connected ? 'Connected' : 'Reconnecting...'}
            </span>
            <span className={`risk-badge ${status === 'active' ? 'risk-low' : status === 'waiting' ? 'risk-medium' : 'risk-high'}`}>
              {status === 'waiting' ? '⏳ Joining...' : status === 'active' ? '🟢 Live' : '🔴 Ended'}
            </span>
          </div>
        </div>

        {error && <div className="alert alert-danger" style={{ margin: '8px 0', flexShrink: 0 }}>{error}</div>}

        {/* Messages */}
        <div style={{ flex: 1, overflowY: 'auto', padding: '12px 0', display: 'flex', flexDirection: 'column', gap: 10 }}>

          {status === 'waiting' && (
            <div style={{ textAlign: 'center', padding: 32, color: 'var(--text-muted)' }}>
              <div style={{ fontSize: 32, marginBottom: 8 }}>⏳</div>
              <div style={{ fontWeight: 600 }}>Connecting to your counselor...</div>
            </div>
          )}

          {status === 'active' && messages.length === 0 && (
            <div style={{ textAlign: 'center', padding: 32, color: 'var(--text-muted)', fontSize: 13 }}>
              Your counselor is here. Feel free to share what's on your mind.
            </div>
          )}

          {messages.map((msg, i) => {
            const isMe = msg.sender_role === 'student';
            return (
              <div key={i} style={{ display: 'flex', justifyContent: isMe ? 'flex-end' : 'flex-start' }}>
                <div style={{ maxWidth: '70%' }}>
                  <div style={{ fontSize: 11, color: 'var(--text-dim)', marginBottom: 3, textAlign: isMe ? 'right' : 'left' }}>
                    {msg.sender_name} · {fmt(msg.timestamp)}
                  </div>
                  <div style={{
                    padding: '10px 14px',
                    borderRadius: isMe ? '16px 16px 4px 16px' : '16px 16px 16px 4px',
                    background: isMe ? 'var(--accent)' : 'var(--surface2)',
                    color: isMe ? '#fff' : 'var(--text)',
                    fontSize: 14, lineHeight: 1.5
                  }}>
                    {msg.message}
                  </div>
                </div>
              </div>
            );
          })}

          {typing && (
            <div style={{ display: 'flex', justifyContent: 'flex-start' }}>
              <div style={{ padding: '10px 14px', borderRadius: '16px 16px 16px 4px', background: 'var(--surface2)', fontSize: 13, color: 'var(--text-muted)' }}>
                Counselor is typing...
              </div>
            </div>
          )}

          {status === 'ended' && (
            <div style={{ textAlign: 'center', padding: 16, color: 'var(--text-muted)', fontSize: 13 }}>
              ── Session ended by counselor ──
              <div style={{ marginTop: 8 }}>
                <button className="btn btn-ghost btn-sm" onClick={() => navigate('/student')}>Back to Dashboard</button>
              </div>
            </div>
          )}

          <div ref={bottomRef} />
        </div>

        {/* Input */}
        {status === 'active' && (
          <div style={{ flexShrink: 0, display: 'flex', gap: 10, paddingTop: 10, borderTop: '1px solid var(--border)' }}>
            <textarea
              className="form-textarea"
              placeholder="Type a message... (Enter to send)"
              value={input}
              onChange={handleTyping}
              onKeyDown={handleKeyDown}
              rows={2}
              style={{ flex: 1, resize: 'none', fontSize: 14 }}
            />
            <button className="btn btn-primary" onClick={sendMessage} disabled={!input.trim()} style={{ alignSelf: 'flex-end', padding: '10px 18px' }}>
              Send
            </button>
          </div>
        )}
      </main>
    </div>
  );
}