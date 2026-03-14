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
  const [regenerating, setRegenerating] = useState(false);
  const [regenError, setRegenError] = useState('');
  const [manualText, setManualText] = useState('');
  const [savingManual, setSavingManual] = useState(false);
  const [manualError, setManualError] = useState('');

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

  // Sync manualText when a session is selected
  useEffect(() => {
    if (!selected) return;
    const manual = selected.summary?.manual?.text || '';
    const ai = selected.summary?.overall_summary || '';
    setManualText(manual || ai || '');
    setManualError('');
  }, [selected]);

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
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 360px', gap: 16 }}>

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

                {/* Summary (always show a summary panel so regenerate is available for previous sessions) */}
                <div className="card" style={{ maxHeight: '75vh', overflowY: 'auto' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12, justifyContent: 'space-between' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <span style={{ fontSize: 18 }}>📝</span>
                      <div className="card-title" style={{ margin: 0 }}>Summary (manual)</div>
                    </div>
                    <div style={{ display: 'flex', gap: 8 }}>
                      <button className="btn btn-primary btn-sm" onClick={async () => {
                        // Save manual summary
                        setManualError('');
                        if (!selected) return setManualError('No session selected');
                        if (!manualText || manualText.trim().length === 0) return setManualError('Summary cannot be empty');
                        setSavingManual(true);
                        try {
                          const res = await API.put(`/chat/${selected._id}/manual-summary`, { text: manualText });
                          if (res.data && res.data.summary) {
                            setSelected(prev => ({ ...prev, summary: res.data.summary }));
                            setSessions(prev => prev.map(s => s._id === selected._id ? { ...s, summary: res.data.summary } : s));
                          }
                        } catch (e) {
                          console.error('Save manual summary failed', e.response?.data || e.message);
                          setManualError(e.response?.data?.message || e.message || 'Save failed');
                        } finally { setSavingManual(false); }
                      }} disabled={savingManual}>
                        {savingManual ? 'Saving...' : 'Save Manual Summary'}
                      </button>
                    </div>
                  </div>

                  {/* If there's an existing summary, show it. Otherwise show a helpful placeholder and keep regenerate available */}
                  <div style={{ padding: 12 }}>
                    {/* Manual summary editor / display */}
                    {manualError && <div className="alert alert-danger" style={{ marginBottom: 10 }}>{manualError}</div>}
                    {selected.summary?.manual ? (
                      <>
                        <div style={{ fontSize: 13, marginBottom: 8, color: 'var(--text-muted)' }}>Manual summary saved by {selected.summary.manual.counselor_name || 'counselor'} on {selected.summary.manual.created_at ? new Date(selected.summary.manual.created_at).toLocaleString() : ''}</div>
                        <div style={{ background: 'var(--surface2)', borderRadius: 8, padding: 12, marginBottom: 14, fontSize: 13, lineHeight: 1.6 }}>{selected.summary.manual.text}</div>
                        <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>You can edit the manual summary below and click Save to update it.</div>
                        <textarea value={manualText} onChange={e => setManualText(e.target.value)} style={{ width: '100%', minHeight: 120, marginTop: 8, padding: 8 }} />
                      </>
                    ) : (
                      <>
                        <div style={{ fontSize: 12, color: 'var(--text-muted)', marginBottom: 8 }}>No manual summary yet. You can write one below (prefilled from AI summary) and click Save to persist.</div>
                        <textarea value={manualText} onChange={e => setManualText(e.target.value)} style={{ width: '100%', minHeight: 160, marginTop: 8, padding: 8 }} />
                      </>
                    )}
                    {/* Show AI-derived fields as read-only guidance (hidden if manual present) */}
                    {!selected.summary?.manual && selected.summary && (
                      <div style={{ marginTop: 12 }}>
                        {selected.summary.overall_summary && (
                          <div style={{ fontSize: 13, marginBottom: 10 }}>
                            <strong>AI (suggested) summary:</strong>
                            <div style={{ background: 'var(--surface3)', borderRadius: 6, padding: 10, marginTop: 6 }}>{selected.summary.overall_summary}</div>
                          </div>
                        )}
                      </div>
                    )}
                    {selected.summary?.problems_identified?.length > 0 && !selected.summary?.manual && (
                      <div style={{ marginTop: 12 }}>
                        <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: 1, marginBottom: 5 }}>AI Problems Identified (suggested)</div>
                        {selected.summary.problems_identified.map((p, i) => (
                          <div key={i} style={{ display: 'flex', gap: 7, marginBottom: 4 }}>
                            <span style={{ color: 'var(--high)' }}>•</span>
                            <span style={{ fontSize: 13, lineHeight: 1.5 }}>{p}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </main>
    </div>
  );
}