import React, { useEffect, useState } from 'react';
import Sidebar from '../../components/Sidebar';
import { API } from '../../context/AuthContext';

export default function CounselorReport() {
  const [loading, setLoading] = useState(true);
  const [sessions, setSessions] = useState([]);
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [includeTranscript, setIncludeTranscript] = useState(false);
  const [predictions, setPredictions] = useState([]);
  const [editingId, setEditingId] = useState(null);
  const [editText, setEditText] = useState('');

  useEffect(() => {
    const qs = [];
    if (start) qs.push(`start=${encodeURIComponent(start)}`);
    if (end) qs.push(`end=${encodeURIComponent(end)}`);
    if (includeTranscript) qs.push('include_transcript=1');
    const url = `/reports/counselor-sessions${qs.length ? '?' + qs.join('&') : ''}`;
    setLoading(true);
    API.get(url)
      .then(r => setSessions(r.data || []))
      .catch(() => setSessions([]))
      .finally(() => setLoading(false));
  }, [start, end, includeTranscript]);

  // Fetch predictions for categorization (high/medium/low)
  useEffect(() => {
    const qs = [];
    if (start) qs.push(`start=${encodeURIComponent(start)}`);
    if (end) qs.push(`end=${encodeURIComponent(end)}`);
    const url = `/reports/predictions${qs.length ? '?' + qs.join('&') : ''}`;
    API.get(url)
      .then(r => setPredictions(r.data || []))
      .catch(() => setPredictions([]));
  }, [start, end]);

  const downloadCsv = async () => {
    try {
      const qs = ['format=csv'];
      if (start) qs.push(`start=${encodeURIComponent(start)}`);
      if (end) qs.push(`end=${encodeURIComponent(end)}`);
      if (includeTranscript) qs.push('include_transcript=1');
      const r = await API.get(`/reports/counselor-sessions?${qs.join('&')}`, { responseType: 'blob' });
      const url = window.URL.createObjectURL(new Blob([r.data]));
      const a = document.createElement('a');
      a.href = url;
      a.download = `counselor_sessions_${Date.now()}.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
    } catch (err) {
      console.error('CSV download failed', err);
      alert('Failed to download CSV');
    }
  };

  const downloadPredictionsCsv = async () => {
    try {
      const qs = ['format=csv'];
      if (start) qs.push(`start=${encodeURIComponent(start)}`);
      if (end) qs.push(`end=${encodeURIComponent(end)}`);
      const r = await API.get(`/reports/predictions?${qs.join('&')}`, { responseType: 'blob' });
      const url = window.URL.createObjectURL(new Blob([r.data]));
      const a = document.createElement('a');
      a.href = url;
      a.download = `predictions_${Date.now()}.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
    } catch (err) {
      console.error('CSV download failed', err);
      alert('Failed to download CSV');
    }
  };

  return (
    <div className="app-layout">
      <Sidebar />
      <main className="main-content fade-in">
        <div className="page-header-row">
          <h2>Counselor Report</h2>
          <p className="text-muted">Reports and exports for counselors.</p>
        </div>

        <div style={{ display: 'flex', gap: 12, marginBottom: 12, alignItems: 'center' }}>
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
            <button className="btn btn-ghost" onClick={downloadCsv}>📥 Export CSV</button>
          </div>
        </div>

        <div className="card">
          {loading ? (
            <div className="spinner" />
          ) : (
            <>
              <div style={{ display: 'flex', gap: 16, marginBottom: 12 }}>
                <div style={{ flex: 1 }}>
                  <div style={{ fontWeight: 700 }}>High Risk</div>
                  <div className="muted">{predictions.filter(p => p.risk_level === 'high').length} students</div>
                  <div className="table-wrap" style={{ marginTop: 8 }}>
                    <table>
                      <thead>
                        <tr><th>Student</th><th>ID</th><th>Score</th><th>Override</th></tr>
                      </thead>
                      <tbody>
                        {predictions.filter(p => p.risk_level === 'high').map(p => (
                          <tr key={p.id}>
                            <td>{p.student_name || p.student_id}</td>
                            <td style={{ fontFamily: 'var(--mono)' }}>{p.student_id}</td>
                            <td style={{ fontFamily: 'var(--mono)' }}>{p.risk_score}</td>
                            <td>{p.counselor_override_level || '—'}</td>
                          </tr>
                        ))}
                        {predictions.filter(p => p.risk_level === 'high').length === 0 && (
                          <tr><td colSpan={4} style={{ textAlign: 'center', color: 'var(--text-muted)', padding: 12 }}>No high-risk students</td></tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>

                <div style={{ flex: 1 }}>
                  <div style={{ fontWeight: 700 }}>Medium Risk</div>
                  <div className="muted">{predictions.filter(p => p.risk_level === 'medium').length} students</div>
                  <div className="table-wrap" style={{ marginTop: 8 }}>
                    <table>
                      <thead>
                        <tr><th>Student</th><th>ID</th><th>Score</th><th>Override</th></tr>
                      </thead>
                      <tbody>
                        {predictions.filter(p => p.risk_level === 'medium').map(p => (
                          <tr key={p.id}>
                            <td>{p.student_name || p.student_id}</td>
                            <td style={{ fontFamily: 'var(--mono)' }}>{p.student_id}</td>
                            <td style={{ fontFamily: 'var(--mono)' }}>{p.risk_score}</td>
                            <td>{p.counselor_override_level || '—'}</td>
                          </tr>
                        ))}
                        {predictions.filter(p => p.risk_level === 'medium').length === 0 && (
                          <tr><td colSpan={4} style={{ textAlign: 'center', color: 'var(--text-muted)', padding: 12 }}>No medium-risk students</td></tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>

                <div style={{ flex: 1 }}>
                  <div style={{ fontWeight: 700 }}>Low / No Risk</div>
                  <div className="muted">{predictions.filter(p => p.risk_level === 'low').length} students</div>
                  <div className="table-wrap" style={{ marginTop: 8 }}>
                    <table>
                      <thead>
                        <tr><th>Student</th><th>ID</th><th>Score</th><th>Override</th></tr>
                      </thead>
                      <tbody>
                        {predictions.filter(p => p.risk_level === 'low').map(p => (
                          <tr key={p.id}>
                            <td>{p.student_name || p.student_id}</td>
                            <td style={{ fontFamily: 'var(--mono)' }}>{p.student_id}</td>
                            <td style={{ fontFamily: 'var(--mono)' }}>{p.risk_score}</td>
                            <td>{p.counselor_override_level || '—'}</td>
                          </tr>
                        ))}
                        {predictions.filter(p => p.risk_level === 'low').length === 0 && (
                          <tr><td colSpan={4} style={{ textAlign: 'center', color: 'var(--text-muted)', padding: 12 }}>No low-risk students</td></tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                <button className="btn btn-ghost" onClick={downloadPredictionsCsv}>Export Predictions CSV</button>
              </div>
            </>
          )}
        </div>
      </main>
    </div>
  );
}
