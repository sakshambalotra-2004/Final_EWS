import { useState, useEffect, useCallback, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import Sidebar from '../../components/Sidebar';
import { API } from '../../context/AuthContext';

const STATUS_COLOR = {
  pending:   'var(--medium)',
  approved:  'var(--low)',
  confirmed: 'var(--low)',
  declined:  'var(--high)',
  active:    'var(--accent)',
  completed: 'var(--text-muted)',
  cancelled: 'var(--text-dim)'
};

const fmt = (d) => new Date(d).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });

const isJoinable = (sr) => {
  if (sr.status !== 'confirmed' && sr.status !== 'active') return false;
  const diff = (new Date() - new Date(sr.scheduled_at)) / 60000;
  return diff >= -10 && diff <= 120;
};

const timeUntil = (d) => {
  const diff = new Date(d) - new Date();
  if (diff <= 0) return 'Now';
  const mins = Math.floor(diff / 60000);
  if (mins < 60) return `in ${mins}m`;
  return `in ${Math.floor(mins / 60)}h ${mins % 60}m`;
};

export default function CounselorSessions() {
  const navigate = useNavigate();
  const [requests, setRequests]         = useState([]);
  const [loading, setLoading]           = useState(true);
  const [fetchError, setFetchError]     = useState('');
  const [tab, setTab]                   = useState('all');
  const [showSchedule, setShowSchedule] = useState(false);
  const [showApprove, setShowApprove]   = useState(null);
  const [form, setForm]                 = useState({ student_id: '', scheduled_date: '', topic: '', notes: '' });
  const [approveForm, setApproveForm]   = useState({ scheduled_date: '', notes: '' });
  const [submitting, setSubmitting]     = useState(false);
  const [error, setError]               = useState('');
  const [joining, setJoining]           = useState(null);

  const loadRef = useRef(null);

  const load = useCallback(async (showSpinner = false) => {
    if (showSpinner) setLoading(true);
    setFetchError('');
    try {
      const r = await API.get('/chat/requests');
      setRequests(r.data);
    } catch (err) {
      console.error('Failed to load sessions:', err);
      setFetchError(err.response?.data?.message || 'Failed to load sessions. Is the server running?');
    } finally {
      setLoading(false);
    }
  }, []);

  loadRef.current = load;

  useEffect(() => { load(true); }, [load]);

  useEffect(() => {
    const t = setInterval(() => loadRef.current(false), 30000);
    return () => clearInterval(t);
  }, []);

  const handleSchedule = async (e) => {
    e.preventDefault();
    setSubmitting(true); setError('');
    try {
      await API.post('/chat/schedule/create', {
        student_id:   form.student_id,
        scheduled_at: form.scheduled_date,
        topic:        form.topic,
        notes:        form.notes,
      });
      setShowSchedule(false);
      setForm({ student_id: '', scheduled_date: '', topic: '', notes: '' });
      load(false);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to schedule session');
    } finally { setSubmitting(false); }
  };

  const handleApprove = async (e) => {
    e.preventDefault();
    setSubmitting(true); setError('');
    try {
      await API.put(`/chat/schedule/${showApprove._id}/approve`, {
        scheduled_at: approveForm.scheduled_date,
        notes:        approveForm.notes,
      });
      setShowApprove(null);
      setApproveForm({ scheduled_date: '', notes: '' });
      load(false);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to approve');
    } finally { setSubmitting(false); }
  };

  const handleDecline = async (id) => {
    const reason = prompt('Reason for declining (optional):') ?? '';
    try {
      await API.put(`/chat/schedule/${id}/decline`, { reason });
      load(false);
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to decline');
    }
  };

  const handleJoin = async (sr) => {
    setJoining(sr._id);
    try {
      const res = await API.post(`/chat/schedule/${sr._id}/open`);
      navigate(`/counselor/chat/${res.data.session_id}`, {
        state: { student_id: sr.student_id, student_name: sr.student_user_id?.name || sr.student_id }
      });
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to open chat room');
    } finally { setJoining(null); }
  };

  const pending   = requests.filter(r => r.status === 'pending');
  const upcoming  = requests.filter(r => (r.status === 'confirmed' || r.status === 'active') && new Date(r.scheduled_at) > new Date(Date.now() - 7200000));
  const past      = requests.filter(r => ['completed', 'declined', 'cancelled'].includes(r.status));
  const displayed = tab === 'pending' ? pending : tab === 'upcoming' ? upcoming : tab === 'past' ? past : requests;

  const reminders = requests.filter(r => {
    const diff = (new Date(r.scheduled_at) - new Date()) / 60000;
    return (r.status === 'confirmed' || r.status === 'active') && diff >= 0 && diff <= 10;
  });

  return (
    <div className="app-layout">
      <Sidebar />
      <main className="main-content fade-in">

        {reminders.map(r => (
          <div key={r._id} className="alert" style={{ background: 'var(--accent-bg)', border: '1px solid var(--accent)', borderRadius: 10, marginBottom: 10, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span>🔔 <strong>Session starting now!</strong> With {r.student_user_id?.name || r.student_id} — {r.topic}</span>
            <button className="btn btn-primary btn-sm" onClick={() => handleJoin(r)} disabled={joining === r._id}>
              {joining === r._id ? '...' : 'Join Now'}
            </button>
          </div>
        ))}

        <div className="page-header-row" style={{ marginBottom: 20 }}>
          <div className="page-header" style={{ margin: 0 }}>
            <h2>Counseling Sessions</h2>
            <p>{pending.length} pending request{pending.length !== 1 ? 's' : ''} · {upcoming.length} upcoming</p>
          </div>
          <button className="btn btn-primary" onClick={() => { setShowSchedule(true); setError(''); }}>+ Schedule Session</button>
        </div>

        <div className="tabs" style={{ marginBottom: 20 }}>
          {[['all', 'All', requests.length], ['pending', 'Pending', pending.length], ['upcoming', 'Upcoming', upcoming.length], ['past', 'Past', past.length]].map(([val, label, count]) => (
            <button key={val} className={`tab ${tab === val ? 'active' : ''}`} onClick={() => setTab(val)}>
              {label} <span style={{ opacity: 0.6, fontSize: 11, marginLeft: 4 }}>{count}</span>
              {val === 'pending' && count > 0 && <span style={{ marginLeft: 4, background: 'var(--high)', color: '#fff', borderRadius: 10, padding: '1px 6px', fontSize: 10 }}>{count}</span>}
            </button>
          ))}
        </div>

        {loading ? (
          <div className="spinner" />
        ) : fetchError ? (
          <div className="card" style={{ textAlign: 'center', padding: 40 }}>
            <div style={{ fontSize: 32, marginBottom: 12 }}>⚠️</div>
            <p style={{ color: 'var(--high)', fontWeight: 600 }}>{fetchError}</p>
            <button className="btn btn-primary" style={{ marginTop: 16 }} onClick={() => load(true)}>Retry</button>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {displayed.map(sr => (
              <div key={sr._id} className="card card-sm" style={{ borderLeft: `3px solid ${STATUS_COLOR[sr.status] || 'var(--border)'}` }}>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr auto', gap: 16, alignItems: 'start' }}>
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 6, flexWrap: 'wrap' }}>
                      <span style={{ fontWeight: 700, fontSize: 14 }}>{sr.student_user_id?.name || sr.student_id}</span>
                      <span className="tag">{sr.student_id}</span>
                      <span style={{ fontSize: 11, background: 'var(--surface2)', padding: '2px 8px', borderRadius: 10, color: 'var(--text-muted)' }}>
                        {sr.initiated_by === 'student' ? '👤 Student request' : '🎓 Counselor scheduled'}
                      </span>
                      <span style={{ fontSize: 12, color: STATUS_COLOR[sr.status], fontWeight: 600 }}>● {sr.status}</span>
                    </div>
                    {sr.topic && <p style={{ fontSize: 13, color: 'var(--text)', marginBottom: 4 }}>📝 {sr.topic}</p>}
                    {sr.notes && <p style={{ fontSize: 12, color: 'var(--text-muted)', marginBottom: 4 }}>💬 {sr.notes}</p>}
                    <div style={{ display: 'flex', gap: 16, fontSize: 12, color: 'var(--text-muted)', flexWrap: 'wrap' }}>
                      <span>📅 {fmt(sr.scheduled_at)}</span>
                      {(sr.status === 'confirmed' || sr.status === 'active') && (
                        <span style={{ color: 'var(--accent)', fontWeight: 600 }}>⏰ {timeUntil(sr.scheduled_at)}</span>
                      )}
                      {sr.initiated_by === 'student' && sr.requested_at && (
                        <span>Student preferred: {fmt(sr.requested_at)}</span>
                      )}
                    </div>
                    {sr.status === 'declined' && sr.decline_reason && (
                      <p style={{ fontSize: 12, color: 'var(--high)', marginTop: 6 }}>Declined: {sr.decline_reason}</p>
                    )}
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6, minWidth: 110 }}>
                    {sr.status === 'pending' && (
                      <>
                        <button className="btn btn-success btn-sm" onClick={() => {
                          setShowApprove(sr);
                          setApproveForm({ scheduled_date: new Date(sr.requested_at || sr.scheduled_at).toISOString().slice(0, 16), notes: '' });
                          setError('');
                        }}>✓ Approve</button>
                        <button className="btn btn-sm" style={{ background: 'var(--high-bg)', color: 'var(--high)', border: '0.5px solid var(--high)', fontSize: 12 }} onClick={() => handleDecline(sr._id)}>
                          ✗ Decline
                        </button>
                      </>
                    )}
                    {isJoinable(sr) && (
                      <button className="btn btn-primary btn-sm" onClick={() => handleJoin(sr)} disabled={joining === sr._id}>
                        {joining === sr._id ? '...' : '💬 Join'}
                      </button>
                    )}
                    {sr.chat_session_id && sr.status === 'completed' && (
                      <button className="btn btn-ghost btn-sm" onClick={() =>
                        sr.intervention_id
                          ? navigate(`/counselor/chat/history/${sr.intervention_id}`)
                          : navigate(`/counselor/chat/session/${sr.chat_session_id?._id || sr.chat_session_id}`)
                      }>
                        📄 Transcript
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ))}
            {displayed.length === 0 && (
              <div className="empty-state card">
                <div style={{ fontSize: 32 }}>📅</div>
                <p style={{ marginTop: 12 }}>No sessions {tab !== 'all' ? `in "${tab}"` : 'yet'}.</p>
                {tab !== 'pending' && <p style={{ fontSize: 13 }}>Schedule a session with a student using the button above.</p>}
              </div>
            )}
          </div>
        )}

        {showSchedule && (
          <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000 }}>
            <div className="card" style={{ width: 460, maxWidth: '95vw' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
                <h3 style={{ margin: 0 }}>Schedule a Session</h3>
                <button className="btn btn-ghost btn-sm" onClick={() => { setShowSchedule(false); setError(''); }}>✕</button>
              </div>
              {error && <div className="alert alert-danger" style={{ marginBottom: 12 }}>{error}</div>}
              <form onSubmit={handleSchedule} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                <div>
                  <label className="form-label">Student ID *</label>
                  <input className="form-input" placeholder="e.g. CS001" value={form.student_id} onChange={e => setForm(p => ({ ...p, student_id: e.target.value }))} required />
                </div>
                <div>
                  <label className="form-label">Scheduled Date & Time *</label>
                  <input className="form-input" type="datetime-local" value={form.scheduled_date} onChange={e => setForm(p => ({ ...p, scheduled_date: e.target.value }))} required min={new Date().toISOString().slice(0, 16)} />
                </div>
                <div>
                  <label className="form-label">Topic / Reason</label>
                  <input className="form-input" placeholder="e.g. Academic performance review" value={form.topic} onChange={e => setForm(p => ({ ...p, topic: e.target.value }))} />
                </div>
                <div>
                  <label className="form-label">Notes (optional)</label>
                  <textarea className="form-textarea" rows={2} placeholder="Any additional notes for the student..." value={form.notes} onChange={e => setForm(p => ({ ...p, notes: e.target.value }))} />
                </div>
                <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
                  <button type="button" className="btn btn-ghost" onClick={() => { setShowSchedule(false); setError(''); }}>Cancel</button>
                  <button type="submit" className="btn btn-primary" disabled={submitting}>{submitting ? 'Scheduling...' : 'Schedule Session'}</button>
                </div>
              </form>
            </div>
          </div>
        )}

        {showApprove && (
          <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000 }}>
            <div className="card" style={{ width: 420, maxWidth: '95vw' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
                <h3 style={{ margin: 0 }}>Approve Session Request</h3>
                <button className="btn btn-ghost btn-sm" onClick={() => { setShowApprove(null); setError(''); }}>✕</button>
              </div>
              <div style={{ background: 'var(--surface2)', borderRadius: 8, padding: 12, marginBottom: 16, fontSize: 13 }}>
                <div><strong>Student:</strong> {showApprove.student_user_id?.name || showApprove.student_id}</div>
                <div><strong>Topic:</strong> {showApprove.topic}</div>
                <div><strong>Requested:</strong> {fmt(showApprove.requested_at || showApprove.scheduled_at)}</div>
              </div>
              {error && <div className="alert alert-danger" style={{ marginBottom: 12 }}>{error}</div>}
              <form onSubmit={handleApprove} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                <div>
                  <label className="form-label">Confirm Date & Time *</label>
                  <input className="form-input" type="datetime-local" value={approveForm.scheduled_date} onChange={e => setApproveForm(p => ({ ...p, scheduled_date: e.target.value }))} required min={new Date().toISOString().slice(0, 16)} />
                  <p style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 4 }}>You can adjust the time if needed.</p>
                </div>
                <div>
                  <label className="form-label">Notes for Student (optional)</label>
                  <textarea className="form-textarea" rows={2} value={approveForm.notes} onChange={e => setApproveForm(p => ({ ...p, notes: e.target.value }))} />
                </div>
                <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
                  <button type="button" className="btn btn-ghost" onClick={() => { setShowApprove(null); setError(''); }}>Cancel</button>
                  <button type="submit" className="btn btn-success" disabled={submitting}>{submitting ? 'Approving...' : '✓ Approve'}</button>
                </div>
              </form>
            </div>
          </div>
        )}

      </main>
    </div>
  );
}