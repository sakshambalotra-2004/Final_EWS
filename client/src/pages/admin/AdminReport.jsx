import React, { useEffect, useState } from 'react';
import Sidebar from '../../components/Sidebar';
import { API } from '../../context/AuthContext';

export default function AdminReport() {
  const [loading, setLoading] = useState(true);
  const [counts, setCounts] = useState({ sessions: 0, interventions: 0, predictions: 0 });
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [includeTranscript, setIncludeTranscript] = useState(false);

  useEffect(() => {
    // Fetch small previews by hitting the JSON endpoints and counting
    Promise.all([
      API.get('/reports/counselor-sessions').catch(() => ({ data: [] })),
      API.get('/reports/interventions').catch(() => ({ data: [] })),
      API.get('/reports/predictions').catch(() => ({ data: [] })),
    ]).then(([sRes, iRes, pRes]) => {
      setCounts({ sessions: (sRes.data || []).length, interventions: (iRes.data || []).length, predictions: (pRes.data || []).length });
    }).finally(() => setLoading(false));
  }, []);

  const download = async (path, filename) => {
    try {
      const r = await API.get(path + '?format=csv', { responseType: 'blob' });
      const url = window.URL.createObjectURL(new Blob([r.data]));
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
    } catch (err) {
      console.error('CSV download failed', err);
      alert('Failed to download CSV');
    }
  };

  const [showInterventions, setShowInterventions] = useState(false);
  const [interventions, setInterventions] = useState([]);
  const [editingInterventionId, setEditingInterventionId] = useState(null);
  const [editNotes, setEditNotes] = useState('');
  const [editStatus, setEditStatus] = useState('');
  const [editScheduled, setEditScheduled] = useState('');
  const [editCompleted, setEditCompleted] = useState('');

  const fetchInterventions = async () => {
    try {
      const qs = [];
      if (start) qs.push(`start=${encodeURIComponent(start)}`);
      if (end) qs.push(`end=${encodeURIComponent(end)}`);
      const url = `/reports/interventions${qs.length ? '?' + qs.join('&') : ''}`;
      const r = await API.get(url);
      setInterventions(r.data || []);
    } catch (err) {
      console.error('fetchInterventions', err);
      setInterventions([]);
    }
  };

  return (
    <div className="app-layout">
      <Sidebar />
      <main className="main-content fade-in">
        <div className="page-header-row">
          <h2>Admin Report</h2>
          <p className="text-muted">Administrative reports and system-wide exports.</p>
        </div>

        <div className="card" style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
          {loading ? (
            <div className="spinner" />
          ) : (
            <>
              <div style={{ width: '100%', marginBottom: 12, display: 'flex', gap: 12, alignItems: 'center' }}>
                <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                  <label style={{ fontSize: 13 }}>Start</label>
                  <input type="date" value={start} onChange={e => setStart(e.target.value)} />
                  <label style={{ fontSize: 13 }}>End</label>
                  <input type="date" value={end} onChange={e => setEnd(e.target.value)} />
                </div>
                <div style={{ marginLeft: 'auto', display: 'flex', gap: 8, alignItems: 'center' }}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <input type="checkbox" checked={includeTranscript} onChange={e => setIncludeTranscript(e.target.checked)} /> Include transcript
                  </label>
                </div>
              </div>
              <div style={{ flex: 1 }}>
                <div style={{ fontWeight: 700 }}>Sessions</div>
                <div className="muted">{counts.sessions} recent sessions</div>
              </div>
              <div style={{ flex: 1 }}>
                <div style={{ fontWeight: 700 }}>Interventions</div>
                <div className="muted">{counts.interventions} items</div>
              </div>
              <div style={{ flex: 1 }}>
                <div style={{ fontWeight: 700 }}>Predictions</div>
                <div className="muted">{counts.predictions} rows</div>
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                <button className="btn btn-ghost" onClick={() => download(`/reports/counselor-sessions?format=csv${start?`&start=${encodeURIComponent(start)}`:''}${end?`&end=${encodeURIComponent(end)}`:''}${includeTranscript?`&include_transcript=1`:''}`, `sessions_${Date.now()}.csv`)}>Export Sessions</button>
                <button className="btn btn-ghost" onClick={() => download(`/reports/interventions?format=csv${start?`&start=${encodeURIComponent(start)}`:''}${end?`&end=${encodeURIComponent(end)}`:''}`, `interventions_${Date.now()}.csv`)}>Export Interventions</button>
                <button className="btn btn-ghost" onClick={() => download(`/reports/predictions?format=csv${start?`&start=${encodeURIComponent(start)}`:''}${end?`&end=${encodeURIComponent(end)}`:''}`, `predictions_${Date.now()}.csv`)}>Export Predictions</button>
              </div>
            </>
          )}
        </div>
        <div style={{ marginTop: 16 }}>
          <button className="btn btn-ghost" onClick={async () => {
            setShowInterventions(s => !s);
            if (!showInterventions) await fetchInterventions();
          }}>{showInterventions ? 'Hide Interventions' : 'Manage Interventions'}</button>
        </div>

        {showInterventions && (
          <div className="card" style={{ marginTop: 12 }}>
            <div style={{ marginBottom: 8, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div style={{ fontWeight: 700 }}>Interventions</div>
              <div>
                <button className="btn btn-ghost" onClick={fetchInterventions}>Refresh</button>
              </div>
            </div>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>ID</th>
                    <th>Student</th>
                    <th>Type</th>
                    <th>Status</th>
                    <th>Notes</th>
                    <th>Scheduled</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {interventions.map(it => (
                    <tr key={it.id}>
                      <td style={{ fontFamily: 'var(--mono)' }}>{it.id}</td>
                      <td>{it.student_id}</td>
                      <td>{it.type}</td>
                      <td>{editingInterventionId === it.id ? (
                        <select value={editStatus} onChange={e => setEditStatus(e.target.value)}>
                          <option value="Scheduled">Scheduled</option>
                          <option value="Active">Active</option>
                          <option value="Completed">Completed</option>
                        </select>
                      ) : it.status}</td>
                      <td style={{ maxWidth: 360 }}>
                        {editingInterventionId === it.id ? (
                          <textarea value={editNotes} onChange={e => setEditNotes(e.target.value)} style={{ width: 360, minHeight: 60 }} />
                        ) : (
                          <div style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{it.notes}</div>
                        )}
                      </td>
                      <td>
                        {editingInterventionId === it.id ? (
                          <div style={{ display: 'flex', gap: 8 }}>
                            <input type="date" value={editScheduled} onChange={e => setEditScheduled(e.target.value)} />
                            <input type="date" value={editCompleted} onChange={e => setEditCompleted(e.target.value)} />
                          </div>
                        ) : (
                          <div style={{ fontFamily: 'var(--mono)' }}>{it.scheduled_date ? new Date(it.scheduled_date).toLocaleDateString() : '—'}</div>
                        )}
                      </td>
                      <td>
                        {editingInterventionId === it.id ? (
                          <div style={{ display: 'flex', gap: 8 }}>
                            <button className="btn btn-primary" onClick={async () => {
                              try {
                                await API.put(`/reports/intervention/${it.id}`, {
                                  notes: editNotes,
                                  status: editStatus,
                                  scheduled_date: editScheduled || null,
                                  completed_date: editCompleted || null
                                });
                                await fetchInterventions();
                                setEditingInterventionId(null);
                              } catch (err) {
                                console.error('save intervention', err);
                                alert('Failed to save');
                              }
                            }}>Save</button>
                            <button className="btn btn-ghost" onClick={() => setEditingInterventionId(null)}>Cancel</button>
                          </div>
                        ) : (
                          <div style={{ display: 'flex', gap: 8 }}>
                            <button className="btn btn-ghost btn-sm" onClick={() => { setEditingInterventionId(it.id); setEditNotes(it.notes || ''); setEditStatus(it.status || 'Scheduled'); setEditScheduled(it.scheduled_date ? it.scheduled_date.split('T')[0] : ''); setEditCompleted(it.completed_date ? it.completed_date.split('T')[0] : ''); }}>Edit</button>
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                  {interventions.length === 0 && (
                    <tr>
                      <td colSpan={7} style={{ textAlign: 'center', color: 'var(--text-muted)', padding: 24 }}>No interventions found</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
