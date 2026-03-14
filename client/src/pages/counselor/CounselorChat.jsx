import { useState, useEffect, useRef } from 'react';
import { useParams, useLocation, useNavigate } from 'react-router-dom';
import { io } from 'socket.io-client';
import Sidebar from '../../components/Sidebar';
import { API } from '../../context/AuthContext';

const SOCKET_URL = 'http://localhost:5000';
const getToken   = () => localStorage.getItem('smart_ews_token');

export default function CounselorChat() {
  const { session_id }            = useParams();
  const { state }                 = useLocation();
  const navigate                  = useNavigate();

  const [messages, setMessages]   = useState([]);
  const [input, setInput]         = useState('');
  const [status, setStatus]       = useState('waiting');
  const [summary, setSummary]     = useState(null);
  const [summaryError, setSummaryError] = useState('');
  const [summaryDebug, setSummaryDebug] = useState('');
  const [ending, setEnding]       = useState(false);
  const [typing, setTyping]       = useState(false);
  const [connected, setConnected] = useState(false);
  const [error, setError]         = useState('');

  const socketRef   = useRef(null);
  const bottomRef   = useRef(null);
  const typingTimer = useRef(null);

  const studentName = state?.student_name || 'Student';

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

    socket.on('disconnect',     ()  => setConnected(false));
    socket.on('session_joined', ({ messages: m, status: s }) => { setMessages(m || []); setStatus(s); });
    socket.on('session_active', ({ status: s }) => setStatus(s));
    socket.on('new_message',    (msg) => setMessages(prev => [...prev, msg]));
    socket.on('user_typing',    ({ role }) => { if (role !== 'counselor') setTyping(true); });
    socket.on('user_stop_typing', () => setTyping(false));
    socket.on('error',          ({ message }) => setError(message));

    // Fetch saved session (summary/transcript) from server so transcript is visible on page load
    (async function fetchSaved() {
      try {
        const saved = await API.get(`/chat/${session_id}`);
        if (saved?.data) {
          if (Array.isArray(saved.data.messages) && saved.data.messages.length) setMessages(saved.data.messages);
          if (saved.data.status) setStatus(saved.data.status);
          if (saved.data.summary) setSummary(saved.data.summary);
        }
      } catch (e) {
        // non-fatal; socket will provide live messages
        console.debug('[FETCH SAVED SESSION] failed:', e.message || e);
      }
    })();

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

  const handleEndSession = async () => {
    if (!window.confirm('End this session? Gemini will generate a summary.')) return;
    setEnding(true);
    setSummaryError('');
    setSummaryDebug('Calling /chat/' + session_id + '/end ...');
    try {
      const res = await API.post(`/chat/${session_id}/end`);
      console.log('[END SESSION] Response:', res.data);
      setSummaryDebug('Response received. attempting to load saved session summary...');
      setStatus('ended');
      // Always fetch the saved session to get the authoritative saved summary (handles cases where backend
      // returned null in the direct POST response but saved a fallback summary)
      try {
        const saved = await API.get(`/chat/${session_id}`);
        console.log('[FETCH SESSION] saved.summary:', saved.data.summary);
        if (saved.data.summary) {
          setSummary(saved.data.summary);
          setSummaryDebug('');
        } else if (res.data?.summary) {
          // As a last resort use the POST response summary if present
          setSummary(res.data.summary);
          setSummaryDebug('');
        } else {
          setSummaryError('AI summary was not generated. Check GEMINI_API_KEY in backend .env and backend logs for errors.');
          setSummaryDebug('saved.data.summary is null/undefined');
        }
      } catch (fetchErr) {
        console.error('[FETCH SESSION ERROR]', fetchErr);
        // If fetching saved session failed, but POST returned a summary, use it
        if (res.data?.summary) {
          setSummary(res.data.summary);
          setSummaryDebug('');
        } else {
          setSummaryError('Could not fetch session data: ' + fetchErr.message);
          setSummaryDebug('');
        }
      }
    } catch (err) {
      console.error('[END SESSION ERROR]', err.response?.data || err.message);
      const msg = err.response?.data?.message || err.message;
      setError('Failed to end session: ' + msg);
      setSummaryDebug('Error: ' + msg);
    } finally { setEnding(false); }
  };

  const fmt = (ts) => new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

  return (
    <div className="app-layout">
      <Sidebar />
      <main className="main-content fade-in" style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden' }}>

        {/* Header */}
        <div className="page-header-row" style={{ flexShrink: 0, paddingBottom: 12, borderBottom: '1px solid var(--border)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <button className="btn btn-ghost btn-sm" onClick={() => navigate('/counselor/interventions')}>← Back</button>
            <div>
              <h2 style={{ margin: 0, fontSize: 18 }}>Chat with {studentName}</h2>
              <p style={{ margin: 0, fontSize: 12, color: 'var(--text-muted)' }}>
                {state?.student_id} · Session {session_id?.slice(-8)}
              </p>
            </div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span style={{ fontSize: 12, color: connected ? 'var(--low)' : 'var(--high)', display: 'flex', alignItems: 'center', gap: 4 }}>
              <span style={{ width: 7, height: 7, borderRadius: '50%', background: connected ? 'var(--low)' : 'var(--high)', display: 'inline-block' }} />
              {connected ? 'Connected' : 'Disconnected'}
            </span>
            <span className={`risk-badge ${status === 'active' ? 'risk-low' : status === 'waiting' ? 'risk-medium' : 'risk-high'}`}>
              {status === 'waiting' ? '⏳ Waiting for student' : status === 'active' ? '🟢 Live' : '🔴 Ended'}
            </span>
            {status !== 'ended' && (
              <button
                className="btn btn-sm"
                style={{ background: 'var(--high-bg)', color: 'var(--high)', border: '0.5px solid var(--high)', fontSize: 12 }}
                onClick={handleEndSession}
                disabled={ending}
              >
                {ending ? 'Ending...' : '⏹ End Session'}
              </button>
            )}
          </div>
        </div>

        {error && <div className="alert alert-danger" style={{ margin: '8px 0', flexShrink: 0 }}>{error}</div>}

        {/* Body */}
  <div style={{ flex: 1, overflow: 'hidden', display: 'grid', gridTemplateColumns: '1fr 380px', gap: 16, padding: '12px 0' }}>

          {/* Chat column */}
          <div style={{ display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>

            {status === 'waiting' && (
              <div style={{ textAlign: 'center', padding: '32px 0', color: 'var(--text-muted)' }}>
                <div style={{ fontSize: 36, marginBottom: 12 }}>⏳</div>
                <div style={{ fontWeight: 600 }}>Waiting for {studentName} to join</div>
                <div style={{ fontSize: 13, marginTop: 6 }}>The student will see a chat notification on their dashboard.</div>
              </div>
            )}

            <div style={{ flex: 1, overflowY: 'auto', padding: '8px 0', display: 'flex', flexDirection: 'column', gap: 10 }}>
              {messages.map((msg, i) => {
                const isMe = msg.sender_role === 'counselor';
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
                    {studentName} is typing...
                  </div>
                </div>
              )}

              {status === 'ended' && (
                <div style={{ textAlign: 'center', padding: 16, color: 'var(--text-muted)', fontSize: 13 }}>── Session ended ──</div>
              )}
              <div ref={bottomRef} />
            </div>

            {/* Input area */}
            {status === 'active' && (
              <div style={{ flexShrink: 0, display: 'flex', gap: 10, paddingTop: 10, borderTop: '1px solid var(--border)' }}>
                <textarea
                  className="form-textarea"
                  placeholder="Type a message... (Enter to send, Shift+Enter for new line)"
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
            {status === 'waiting' && (
              <div style={{ flexShrink: 0, paddingTop: 10, borderTop: '1px solid var(--border)', textAlign: 'center' }}>
                <span style={{ fontSize: 12, color: 'var(--text-dim)' }}>Chat will unlock once the student joins</span>
              </div>
            )}
            {status === 'ended' && !summary && (
              <div style={{ flexShrink: 0, padding: '16px 0' }}>
                {summaryError ? (
                  <div style={{ background: 'var(--high-bg)', border: '1px solid var(--high)', borderRadius: 10, padding: 16 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10 }}>
                      <span style={{ fontSize: 18 }}>⚠️</span>
                      <span style={{ fontWeight: 700, color: 'var(--high)', fontSize: 14 }}>AI Summary Failed</span>
                    </div>
                    <p style={{ fontSize: 13, color: 'var(--high)', marginBottom: 10 }}>{summaryError}</p>
                    {summaryDebug && (
                      <pre style={{ fontSize: 11, background: 'rgba(0,0,0,0.15)', padding: 8, borderRadius: 6, color: 'var(--text-muted)', whiteSpace: 'pre-wrap', wordBreak: 'break-all', marginBottom: 10 }}>
                        {summaryDebug}
                      </pre>
                    )}
                    <button className="btn btn-sm" style={{ background: 'var(--high-bg)', color: 'var(--high)', border: '1px solid var(--high)' }}
                      onClick={async () => {
                        setSummaryError('');
                        setSummaryDebug('Retrying — fetching saved session...');
                        try {
                          const saved = await API.get(`/chat/${session_id}`);
                          console.log('[RETRY FETCH]', saved.data.summary);
                          if (saved.data.summary) {
                            setSummary(saved.data.summary);
                            setSummaryDebug('');
                          } else {
                            setSummaryError('Still no summary saved. Gemini API call failed — check backend terminal logs.');
                            setSummaryDebug('GET /chat/' + session_id + ' → summary: ' + JSON.stringify(saved.data.summary));
                          }
                        } catch (e) {
                          setSummaryError('Fetch failed: ' + e.message);
                          setSummaryDebug('');
                        }
                      }}>
                      🔄 Retry Fetch Summary
                    </button>
                  </div>
                ) : (
                  <div style={{ textAlign: 'center', padding: '12px 0' }}>
                    <span style={{ fontSize: 13, color: 'var(--text-muted)' }}>⚙️ Generating AI summary with Gemini...</span>
                    <div className="spinner" style={{ margin: '8px auto' }} />
                    {summaryDebug && (
                      <pre style={{ fontSize: 10, color: 'var(--text-dim)', marginTop: 10, textAlign: 'left', background: 'var(--surface2)', padding: 8, borderRadius: 6, whiteSpace: 'pre-wrap', wordBreak: 'break-all' }}>
                        🔍 {summaryDebug}
                      </pre>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Right column: show AI summary (if present) and always show transcript so the counselor can review */}
          <div style={{ overflowY: 'auto' }}>
            <div className="card fade-in" style={{ border: '1px solid var(--accent)', borderLeft: '4px solid var(--accent)', padding: 16 }}>
              {summary ? (
                <>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12 }}>
                    <span style={{ fontSize: 18 }}>🤖</span>
                    <div className="card-title" style={{ margin: 0 }}>AI Session Summary</div>
                  </div>
                  {summary.overall_summary && (
                    <div style={{ background: 'var(--surface2)', borderRadius: 8, padding: 12, marginBottom: 12, fontSize: 13, lineHeight: 1.6 }}>{summary.overall_summary}</div>
                  )}
                  {summary.emotional_state && (
                    <div style={{ marginBottom: 10 }}>
                      <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: 1, marginBottom: 6 }}>Emotional State</div>
                      <div style={{ fontSize: 13, padding: '8px 12px', background: 'var(--medium-bg)', borderRadius: 8, color: 'var(--medium)' }}>{summary.emotional_state}</div>
                    </div>
                  )}
                  {summary.problems_identified?.length > 0 && (
                    <div style={{ marginBottom: 10 }}>
                      <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: 1, marginBottom: 6 }}>Problems Identified</div>
                      {summary.problems_identified.map((p, i) => (
                        <div key={i} style={{ display: 'flex', gap: 8, marginBottom: 5 }}>
                          <span style={{ color: 'var(--high)' }}>•</span>
                          <span style={{ fontSize: 13, lineHeight: 1.5 }}>{p}</span>
                        </div>
                      ))}
                    </div>
                  )}
                  {summary.academic_issues?.length > 0 && (
                    <div style={{ marginBottom: 10 }}>
                      <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: 1, marginBottom: 6 }}>Academic Issues</div>
                      {summary.academic_issues.map((a, i) => (
                        <div key={i} style={{ display: 'flex', gap: 8, marginBottom: 5 }}>
                          <span style={{ color: 'var(--medium)' }}>•</span>
                          <span style={{ fontSize: 13, lineHeight: 1.5 }}>{a}</span>
                        </div>
                      ))}
                    </div>
                  )}
                  {summary.recommended_steps?.length > 0 && (
                    <div style={{ marginBottom: 10 }}>
                      <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: 1, marginBottom: 6 }}>Recommended Next Steps</div>
                      {summary.recommended_steps.map((s, i) => (
                        <div key={i} style={{ display: 'flex', gap: 8, marginBottom: 5 }}>
                          <span style={{ color: 'var(--low)', fontWeight: 700 }}>{i + 1}.</span>
                          <span style={{ fontSize: 13, lineHeight: 1.5 }}>{s}</span>
                        </div>
                      ))}
                    </div>
                  )}
                  <div className="divider" />
                </>
              ) : (
                <div style={{ marginBottom: 8 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
                    <span style={{ fontSize: 18 }}>💬</span>
                    <div className="card-title" style={{ margin: 0 }}>Transcript</div>
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--text-muted)', marginBottom: 8 }}>No AI summary yet — transcript below.</div>
                </div>
              )}

              {/* Transcript block (always shown) */}
              <div style={{ marginTop: 6 }}>
                <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: 1, marginBottom: 6 }}>Full Transcript</div>
                <pre style={{ maxHeight: 420, overflowY: 'auto', background: 'var(--surface2)', padding: 10, borderRadius: 8, fontSize: 12, lineHeight: 1.4, whiteSpace: 'pre-wrap' }}>
                  {summary?.transcript || messages.map(m => `[${m.sender_role.toUpperCase()}] ${m.sender_name}: ${m.message}`).join('\n')}
                </pre>
                <div style={{ marginTop: 12 }}>
                  <button className="btn btn-ghost btn-sm" style={{ width: '100%', justifyContent: 'center' }} onClick={() => navigate('/counselor/interventions')}>
                    ← Back to Interventions
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}