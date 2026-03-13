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

const STATUS_LABEL = {
  pending:   '⏳ Pending approval',
  approved:  '✅ Approved',
  confirmed: '✅ Confirmed',
  declined:  '❌ Declined',
  active:    '🟢 In progress',
  completed: '✓ Completed',
  cancelled:  'Cancelled'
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
  if (mins < 60) return `in ${mins} min`;
  return `in ${Math.floor(mins / 60)}h ${mins % 60}m`;
};

export default function StudentSessions() {
  const navigate = useNavigate();
  const [requests, setRequests]     = useState([]);
  const [loading, setLoading]       = useState(true);
  const [fetchError, setFetchError] = useState('');
  const [showForm, setShowForm]     = useState(false);
  const [form, setForm]             = useState({ requested_at: '', topic: '' });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError]           = useState('');
  const [success, setSuccess]       = useState('');
  const [joining, setJoining]       = useState(null);

  const loadRef = useRef(null);

  const load = useCallback(async (showSpinner = false) => {
    if (showSpinner) setLoading(true);
    setFetchError('');
    try {
      const r = await API.get('/chat/my-requests');
      setRequests(r.data);
    } catch (err) {
      setFetchError(err.response?.data?.message || 'Failed to load sessions.');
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

  const handleRequest = async (e) => {
    e.preventDefault();
    setSubmitting(true); setError(''); setSuccess('');
    try {
      await API.post('/chat/student-request', {
        requested_at: form.requested_at,
        topic:        form.topic,
      });
      setSuccess('Session request sent! Your counselor will review and confirm a time.');
      setShowForm(false);
      setForm({ requested_at: '', topic: '' });
      load(false);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to send request');
    } finally { setSubmitting(false); }
  };

  const handleJoin = async (sr) => {
    setJoining(sr._id);
    try {
      const res = await API.post(`/chat/session/${sr._id}/join`);
      navigate(`/student/chat/${res.data.session_id}`);
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to join session');
    } finally { setJoining(null); }
  };

  const reminders = requests.filter(r => {
    const diff = (new Date(r.scheduled_at) - new Date()) / 60000;
    return (r.status === 'confirmed' || r.status === 'active') && diff >= 0 && diff <= 10;
  });

  const upcoming = requests.filter(r => r.status === 'confirmed' || r.status === 'active');
  const past     = requests.filter(r => ['completed', 'declined', 'cancelled'].includes(r.status));
  const pending  = requests.filter(r => r.status === 'pending');

  return (
    <div className="app-layout">
      <Sidebar />
      <main className="main-content fade-in">

        {reminders.map(r => (
          <div key={r._id} className="alert" style={{ background: 'var(--accent-bg)', border: '1px solid var(--accent)', borderRadius: 10, marginBottom: 10, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div>
              <strong>🔔 Your counseling session is starting now!</strong>
              <div style={{ fontSize: 12, marginTop: 2 }}>{r.topic} · with {r.counselor_id?.name}</div>
            </div>
            <button className="btn btn-primary btn-sm" onClick={() => handleJoin(r)} disabled={joining === r._id}>
              {joining === r._id ? '...' : 'Join Now'}
            </button>
          </div>
        ))}

        <div className="page-header-row" style={{ marginBottom: 20 }}>
          <div className="page-header" style={{ margin: 0 }}>
            <h2>My Counseling Sessions</h2>
            <p>{upcoming.length} upcoming · {pending.length} pending approval</p>
          </div>
          <button className="btn btn-primary" onClick={() => { setShowForm(true); setError(''); }}>+ Request Session</button>
        </div>

        {success && <div className="alert alert-success" style={{ marginBottom: 16 }}>{success}</div>}

        {loading ? (
          <div className="spinner" />
        ) : fetchError ? (
          <div className="card" style={{ textAlign: 'center', padding: 40 }}>
            <div style={{ fontSize: 32, marginBottom: 12 }}>⚠️</div>
            <p style={{ color: 'var(--high)', fontWeight: 600 }}>{fetchError}</p>
            <button className="btn btn-primary" style={{ marginTop: 16 }} onClick={() => load(true)}>Retry</button>
          </div>
        ) : (
          <>
            {/* Upcoming */}
            {upcoming.length > 0 && (
              <div style={{ marginBottom: 24 }}>
                <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: 1, marginBottom: 10 }}>Upcoming Sessions</div>
                {upcoming.map(sr => (
                  <div key={sr._id} className="card card-sm" style={{ borderLeft: '3px solid var(--low)', marginBottom: 10 }}>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr auto', gap: 12, alignItems: 'center' }}>
                      <div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 6, flexWrap: 'wrap' }}>
                          <span style={{ fontWeight: 700 }}>Session with {sr.counselor_id?.name || 'Counselor'}</span>
                          <span style={{ fontSize: 12, color: STATUS_COLOR[sr.status], fontWeight: 600 }}>{STATUS_LABEL[sr.status]}</span>
                        </div>
                        {sr.topic && <p style={{ fontSize: 13, color: 'var(--text)', marginBottom: 4 }}>📝 {sr.topic}</p>}
                        {sr.notes && <p style={{ fontSize: 12, color: 'var(--text-muted)', marginBottom: 4 }}>💬 Counselor note: {sr.notes}</p>}
                        <div style={{ display: 'flex', gap: 16, fontSize: 12, color: 'var(--text-muted)' }}>
                          <span>📅 {fmt(sr.scheduled_at)}</span>
                          <span style={{ color: 'var(--accent)', fontWeight: 600 }}>⏰ {timeUntil(sr.scheduled_at)}</span>
                        </div>
                      </div>
                      <div>
                        {isJoinable(sr) ? (
                          <button className="btn btn-primary btn-sm" onClick={() => handleJoin(sr)} disabled={joining === sr._id}>
                            {joining === sr._id ? '...' : '💬 Join Session'}
                          </button>
                        ) : (
                          <div style={{ fontSize: 11, color: 'var(--text-muted)', textAlign: 'center' }}>
                            Join button appears<br />10 min before
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Pending */}
            {pending.length > 0 && (
              <div style={{ marginBottom: 24 }}>
                <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: 1, marginBottom: 10 }}>Awaiting Approval</div>
                {pending.map(sr => (
                  <div key={sr._id} className="card card-sm" style={{ borderLeft: '3px solid var(--medium)', marginBottom: 10, opacity: 0.85 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 6 }}>
                      <span style={{ fontWeight: 600 }}>Requested Session</span>
                      <span style={{ fontSize: 12, color: 'var(--medium)', fontWeight: 600 }}>⏳ Pending</span>
                    </div>
                    {sr.topic && <p style={{ fontSize: 13, marginBottom: 4 }}>📝 {sr.topic}</p>}
                    <p style={{ fontSize: 12, color: 'var(--text-muted)' }}>Preferred: {fmt(sr.requested_at || sr.scheduled_at)}</p>
                  </div>
                ))}
              </div>
            )}

            {/* Past */}
            {past.length > 0 && (
              <div>
                <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: 1, marginBottom: 10 }}>Past Sessions</div>
                {past.map(sr => (
                  <div key={sr._id} className="card card-sm" style={{ borderLeft: '3px solid var(--border)', marginBottom: 10, opacity: 0.7 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 4, flexWrap: 'wrap' }}>
                      <span style={{ fontWeight: 600, fontSize: 13 }}>Session with {sr.counselor_id?.name || 'Counselor'}</span>
                      <span style={{ fontSize: 12, color: STATUS_COLOR[sr.status] }}>{STATUS_LABEL[sr.status]}</span>
                    </div>
                    {sr.topic && <p style={{ fontSize: 12, color: 'var(--text-muted)' }}>📝 {sr.topic}</p>}
                    <p style={{ fontSize: 11, color: 'var(--text-dim)' }}>{fmt(sr.scheduled_at)}</p>
                    {sr.status === 'declined' && sr.decline_reason && (
                      <p style={{ fontSize: 12, color: 'var(--high)', marginTop: 4 }}>Reason: {sr.decline_reason}</p>
                    )}
                  </div>
                ))}
              </div>
            )}

            {requests.length === 0 && (
              <div className="empty-state card">
                <div style={{ fontSize: 36 }}>💬</div>
                <p style={{ marginTop: 12, fontWeight: 600 }}>No sessions yet</p>
                <p style={{ fontSize: 13, color: 'var(--text-muted)', marginTop: 4 }}>
                  Request a session with your counselor if you need academic guidance.
                </p>
                <button className="btn btn-primary" style={{ marginTop: 16 }} onClick={() => setShowForm(true)}>
                  Request a Session
                </button>
              </div>
            )}
          </>
        )}

        {/* Request Modal */}
        {showForm && (
          <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000 }}>
            <div className="card" style={{ width: 440, maxWidth: '95vw' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
                <h3 style={{ margin: 0 }}>Request a Counseling Session</h3>
                <button className="btn btn-ghost btn-sm" onClick={() => { setShowForm(false); setError(''); }}>✕</button>
              </div>
              <p style={{ fontSize: 13, color: 'var(--text-muted)', marginBottom: 16 }}>
                Your counselor will review your request and confirm a time.
              </p>
              {error && <div className="alert alert-danger" style={{ marginBottom: 12 }}>{error}</div>}
              <form onSubmit={handleRequest} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                <div>
                  <label className="form-label">Preferred Date & Time *</label>
                  <input
                    className="form-input"
                    type="datetime-local"
                    value={form.requested_at}
                    onChange={e => setForm(p => ({ ...p, requested_at: e.target.value }))}
                    required
                    min={new Date().toISOString().slice(0, 16)}
                  />
                </div>
                <div>
                  <label className="form-label">Reason / Topic *</label>
                  <textarea
                    className="form-textarea"
                    rows={3}
                    placeholder="e.g. I'm struggling with my midterm grades and want to discuss an improvement plan..."
                    value={form.topic}
                    onChange={e => setForm(p => ({ ...p, topic: e.target.value }))}
                    required
                  />
                </div>
                <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
                  <button type="button" className="btn btn-ghost" onClick={() => { setShowForm(false); setError(''); }}>Cancel</button>
                  <button type="submit" className="btn btn-primary" disabled={submitting}>
                    {submitting ? 'Sending...' : 'Send Request'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}