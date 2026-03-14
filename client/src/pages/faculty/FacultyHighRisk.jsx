import React, { useEffect, useState } from 'react';
import Sidebar from '../../components/Sidebar';
import { API } from '../../context/AuthContext';

export default function FacultyHighRisk() {
  const [loading, setLoading] = useState(true);
  const [rows, setRows] = useState([]);
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [search, setSearch] = useState('');
  const [editingId, setEditingId] = useState(null);
  const [overrideLevel, setOverrideLevel] = useState('');
  const [overrideRemarks, setOverrideRemarks] = useState('');

  useEffect(() => {
    const qs = ['risk=high'];
    if (start) qs.push(`start=${encodeURIComponent(start)}`);
    if (end) qs.push(`end=${encodeURIComponent(end)}`);
    if (search) qs.push(`q=${encodeURIComponent(search)}`);
    setLoading(true);
    API.get('/reports/predictions?' + qs.join('&'))
      .then(r => setRows(r.data || []))
      .catch(() => setRows([]))
      .finally(() => setLoading(false));
  }, [start, end, search]);

  const download = async () => {
    try {
      const qs = ['risk=high', 'format=csv'];
      if (start) qs.push(`start=${encodeURIComponent(start)}`);
      if (end) qs.push(`end=${encodeURIComponent(end)}`);
      const r = await API.get('/reports/predictions?' + qs.join('&'), { responseType: 'blob' });
      const url = window.URL.createObjectURL(new Blob([r.data]));
      const a = document.createElement('a');
      a.href = url;
      a.download = `high_risk_${Date.now()}.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
    } catch (err) {
      console.error(err);
      alert('Failed to download CSV');
    }
  };

  return (
    <div className="app-layout">
      <Sidebar />
      <main className="main-content fade-in">
        <div className="page-header-row">
          <h2>High-Risk Students</h2>
          <p className="text-muted">List of students flagged as high risk for faculty review.</p>
        </div>

        <div style={{ display: 'flex', gap: 12, marginBottom: 12, alignItems: 'center' }}>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <label style={{ fontSize: 13 }}>Start</label>
            <input type="date" value={start} onChange={e => setStart(e.target.value)} />
            <label style={{ fontSize: 13 }}>End</label>
            <input type="date" value={end} onChange={e => setEnd(e.target.value)} />
            <label style={{ fontSize: 13, marginLeft: 12 }}>Search</label>
            <input placeholder="student id or name" value={search} onChange={e => setSearch(e.target.value)} style={{ width: 220 }} />
          </div>
          <div style={{ marginLeft: 'auto', display: 'flex', gap: 8 }}>
            <button className="btn btn-ghost" onClick={download}>📥 Export CSV</button>
          </div>
        </div>

        <div className="card">
          {loading ? <div className="spinner" /> : (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Student</th>
                    <th>Risk Level</th>
                    <th>Risk Score</th>
                    <th>Override</th>
                    <th>Created</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map(r => (
                    <tr key={r.id || `${r.student_id}_${r.created_at}`}>
                      <td>{r.student_id}</td>
                      <td><span className={`risk-badge risk-${r.risk_level}`}>{r.risk_level}</span></td>
                      <td style={{ fontFamily: 'var(--mono)' }}>{r.risk_score}</td>
                      <td>
                        {editingId === r.id ? (
                          <div>
                            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                              <select value={overrideLevel} onChange={e => setOverrideLevel(e.target.value)}>
                                <option value="">(no override)</option>
                                <option value="high">high</option>
                                <option value="medium">medium</option>
                                <option value="low">low</option>
                              </select>
                            </div>
                            <textarea placeholder="Remarks" value={overrideRemarks} onChange={e => setOverrideRemarks(e.target.value)} style={{ width: 360, minHeight: 60, marginTop: 8 }} />
                            <div style={{ marginTop: 8, display: 'flex', gap: 8 }}>
                              <button className="btn btn-primary" onClick={async () => {
                                try {
                                  await API.put(`/reports/prediction/${r.id}`, { risk_level: overrideLevel || null, remarks: overrideRemarks || '' });
                                  setRows(prev => prev.map(x => x.id === r.id ? { ...x, counselor_override_level: overrideLevel, counselor_override_remarks: overrideRemarks } : x));
                                  setEditingId(null);
                                  setOverrideLevel('');
                                  setOverrideRemarks('');
                                } catch (err) {
                                  console.error('Save failed', err);
                                  alert('Failed to save override');
                                }
                              }}>Save</button>
                              <button className="btn btn-ghost" onClick={() => { setEditingId(null); setOverrideLevel(''); setOverrideRemarks(''); }}>Cancel</button>
                            </div>
                          </div>
                        ) : (
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                            <div>{r.counselor_override_level || '—'}</div>
                            <button className="btn btn-ghost btn-sm" onClick={() => { setEditingId(r.id); setOverrideLevel(r.counselor_override_level || ''); setOverrideRemarks(r.counselor_override_remarks || ''); }}>✏️ Edit</button>
                          </div>
                        )}
                      </td>
                      <td style={{ fontFamily: 'var(--mono)' }}>{r.created_at ? new Date(r.created_at).toLocaleString() : '—'}</td>
                    </tr>
                  ))}
                  {rows.length === 0 && (
                    <tr>
                      <td colSpan={5} style={{ textAlign: 'center', color: 'var(--text-muted)', padding: 24 }}>No high-risk students found</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
