import { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import Sidebar from '../../components/Sidebar';
import { API } from '../../context/AuthContext';

export default function ChatTranscript() {
  const { intervention_id, session_id } = useParams();
  const navigate              = useNavigate();
  const [sessions, setSessions] = useState([]);
  const [selected, setSelected] = useState(null);
  const [loading, setLoading]   = useState(true);
  const [error, setError]       = useState('');

  useEffect(() => {
    const fetch = intervention_id
      ? API.get(`/chat/intervention/${intervention_id}`)
      : API.get(`/chat/${session_id}`).then(r => ({ data: [r.data] }));

    fetch
      .then(r => {
        setSessions(r.data);
        if (r.data.length > 0) setSelected(r.data[0]);
      })
      .catch(() => setError('Failed to load chat history'))
      .finally(() => setLoading(false));
  }, [intervention_id, session_id]);

  const fmt     = (ts) => new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  const fmtDate = (ts) => new Date(ts).toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' });

  return (
    <div className="app-layout">
      <Sidebar />
      <main className="main-content fade-in">

        <div className="page-header-row" style={{ marginBottom: 20 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <button className="btn btn-ghost btn-sm" onClick={() => navigate('/counselor/interventions')}>← Back</button>
            <div>
              <h2 style={{ margin: 0, fontSize: 18 }}>Chat Transcript</h2>
              <p style={{ margin: 0, fontSize: 12, color: 'var(--text-muted)' }}>{sessions.length} session{sessions.length !== 1 ? 's' : ''} found</p>
            </div>
          </div>
        </div>

        {error && <div className="alert alert-danger">{error}</div>}
        {loading && <div className="spinner" />}

        {!loading && sessions.length === 0 && (
          <div className="empty-state card">
            <div style={{ fontSize: 32 }}>💬</div>
            <p style={{ marginTop: 12 }}>No chat sessions found for this intervention.</p>
          </div>
        )}

        {!loading && sessions.length > 0 && (
          <div style={{ display: 'grid', gridTemplateColumns: sessions.length > 1 ? '220px 1fr' : '1fr', gap: 16 }}>

            {/* Session list (only shown if multiple sessions) */}
            {sessions.length > 1 && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {sessions.map((s, i) => (
                  <div
                    key={s._id}
                    className="card card-sm"
                    onClick={() => setSelected(s)}
                    style={{
                      cursor: 'pointer',
                      border: selected?._id === s._id ? '1px solid var(--accent)' : '1px solid var(--border)',
                      background: selected?._id === s._id ? 'var(--accent-bg)' : 'var(--surface)'
                    }}
                  >
                    <div style={{ fontWeight: 600, fontSize: 13 }}>Session {i + 1}</div>
                    <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 4 }}>{fmtDate(s.createdAt)}</div>
                    <div style={{ fontSize: 11, color: 'var(--text-dim)', marginTop: 2 }}>{s.messages.length} messages</div>
                  </div>
                ))}
              </div>
            )}

            {/* Transcript + Summary */}
            {selected && (
              <div style={{ display: 'grid', gridTemplateColumns: selected.summary ? '1fr 360px' : '1fr', gap: 16 }}>

                {/* Messages */}
                <div className="card" style={{ maxHeight: '75vh', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <div style={{ fontWeight: 600, fontSize: 13, marginBottom: 8, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: 1 }}>
                    Transcript · {fmtDate(selected.createdAt)}
                  </div>
                  {selected.messages.length === 0 && (
                    <div style={{ textAlign: 'center', padding: 24, color: 'var(--text-muted)', fontSize: 13 }}>No messages in this session.</div>
                  )}
                  {selected.messages.map((msg, i) => {
                    const isMe = msg.sender_role === 'counselor';
                    return (
                      <div key={i} style={{ display: 'flex', justifyContent: isMe ? 'flex-end' : 'flex-start' }}>
                        <div style={{ maxWidth: '72%' }}>
                          <div style={{ fontSize: 11, color: 'var(--text-dim)', marginBottom: 3, textAlign: isMe ? 'right' : 'left' }}>
                            {msg.sender_name} · {fmt(msg.timestamp)}
                          </div>
                          <div style={{
                            padding: '9px 13px',
                            borderRadius: isMe ? '14px 14px 4px 14px' : '14px 14px 14px 4px',
                            background: isMe ? 'var(--accent)' : 'var(--surface2)',
                            color: isMe ? '#fff' : 'var(--text)',
                            fontSize: 13, lineHeight: 1.5
                          }}>
                            {msg.message}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Summary */}
                {selected.summary && (
                  <div className="card" style={{ maxHeight: '75vh', overflowY: 'auto' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 16 }}>
                      <span style={{ fontSize: 18 }}>🤖</span>
                      <div className="card-title" style={{ margin: 0 }}>AI Summary</div>
                    </div>
                    {selected.summary.overall_summary && (
                      <div style={{ background: 'var(--surface2)', borderRadius: 8, padding: 12, marginBottom: 14, fontSize: 13, lineHeight: 1.6 }}>
                        {selected.summary.overall_summary}
                      </div>
                    )}
                    {selected.summary.emotional_state && (
                      <div style={{ marginBottom: 12 }}>
                        <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: 1, marginBottom: 5 }}>Emotional State</div>
                        <div style={{ fontSize: 13, padding: '7px 11px', background: 'var(--medium-bg)', borderRadius: 8, color: 'var(--medium)' }}>
                          {selected.summary.emotional_state}
                        </div>
                      </div>
                    )}
                    {selected.summary.problems_identified?.length > 0 && (
                      <div style={{ marginBottom: 12 }}>
                        <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: 1, marginBottom: 5 }}>Problems Identified</div>
                        {selected.summary.problems_identified.map((p, i) => (
                          <div key={i} style={{ display: 'flex', gap: 7, marginBottom: 4 }}>
                            <span style={{ color: 'var(--high)' }}>•</span>
                            <span style={{ fontSize: 13, lineHeight: 1.5 }}>{p}</span>
                          </div>
                        ))}
                      </div>
                    )}
                    {selected.summary.academic_issues?.length > 0 && (
                      <div style={{ marginBottom: 12 }}>
                        <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: 1, marginBottom: 5 }}>Academic Issues</div>
                        {selected.summary.academic_issues.map((a, i) => (
                          <div key={i} style={{ display: 'flex', gap: 7, marginBottom: 4 }}>
                            <span style={{ color: 'var(--medium)' }}>•</span>
                            <span style={{ fontSize: 13, lineHeight: 1.5 }}>{a}</span>
                          </div>
                        ))}
                      </div>
                    )}
                    {selected.summary.recommended_steps?.length > 0 && (
                      <div style={{ marginBottom: 12 }}>
                        <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: 1, marginBottom: 5 }}>Recommended Next Steps</div>
                        {selected.summary.recommended_steps.map((s, i) => (
                          <div key={i} style={{ display: 'flex', gap: 7, marginBottom: 4 }}>
                            <span style={{ color: 'var(--low)', fontWeight: 700 }}>{i + 1}.</span>
                            <span style={{ fontSize: 13, lineHeight: 1.5 }}>{s}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </main>
    </div>
  );
}