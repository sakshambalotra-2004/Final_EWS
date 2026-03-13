import { useState } from 'react';
import Sidebar from '../../components/Sidebar';
import { API } from '../../context/AuthContext';

const SAMPLE_CSV = `student_id,name,email,parent_email,dept,semester,past_cgpa,enrolled_subjects
CS2201,Aisha Rahman,aisha@university.edu,parent.aisha@gmail.com,CS,2,9.10,CS301;CS302;CS303;CS304
CS2202,James Wilson,james@university.edu,parent.james@gmail.com,CS,5,2.58,CS301;CS302;CS303;CS304`;

export default function AdminUploadRecords() {
  const [file, setFile] = useState(null);
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleUpload = async () => {
    if (!file) return;
    setLoading(true); setError(''); setResult(null);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const r = await API.post('/admin/uploadrecords', fd, { headers: { 'Content-Type': 'multipart/form-data' } });
      setResult(r.data);
    } catch (err) {
      setError(err.response?.data?.message || 'Upload failed');
    } finally {
      setLoading(false);
    }
  };

  const downloadSample = () => {
    const blob = new Blob([SAMPLE_CSV], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a'); a.href = url; a.download = 'sample_students.csv'; a.click();
  };

  const requiredFields = [
    { col: 'student_id',        ex: 'CS2201',                 note: 'Unique student ID' },
    { col: 'name',              ex: 'Aisha Rahman',           note: 'Full name' },
    { col: 'email',             ex: 'aisha@university.edu',   note: 'University email' },
    { col: 'parent_email',      ex: 'parent@gmail.com',       note: 'Parent contact email' },
    { col: 'dept',              ex: 'CS',                     note: 'CS | EE | ME | BBA | IT | CIVIL | MECH' },
    { col: 'semester',          ex: '3',                      note: 'Current semester (1–8)' },
    { col: 'past_cgpa',         ex: '7.50',                   note: 'Previous CGPA (0.0–10.0)' },
    { col: 'enrolled_subjects', ex: 'CS301;CS302',            note: 'Semicolon-separated subject codes' },
  ];

  return (
    <div className="app-layout">
      <Sidebar />
      <main className="main-content fade-in">
        <div className="page-header-row">
          <div className="page-header" style={{ margin: 0 }}>
            <h2>Upload Student Records</h2>
            <p>Import student master data for the semester</p>
          </div>
          <button className="btn btn-ghost" onClick={downloadSample}>↓ Download Sample CSV</button>
        </div>

        <div style={{ marginTop: 28 }} className="grid-2">
          {/* Upload card */}
          <div>
            <div className="card" style={{ marginBottom: 20 }}>
              <div className="card-title">Upload CSV File</div>
              <div
                className="upload-zone"
                onClick={() => document.getElementById('csv-input').click()}
              >
                <input
                  id="csv-input" type="file" accept=".csv"
                  onChange={e => setFile(e.target.files[0])}
                />
                <div style={{ fontSize: 32, marginBottom: 12 }}>📄</div>
                {file ? (
                  <>
                    <p style={{ fontWeight: 600 }}>{file.name}</p>
                    <p style={{ color: 'var(--text-muted)', fontSize: 13 }}>{(file.size / 1024).toFixed(1)} KB</p>
                  </>
                ) : (
                  <>
                    <p style={{ fontWeight: 600 }}>Click to select CSV file</p>
                    <p style={{ color: 'var(--text-muted)', fontSize: 13 }}>or drag and drop here</p>
                  </>
                )}
              </div>

              {error  && <div className="alert alert-danger"  style={{ marginTop: 12 }}>{error}</div>}
              {result && (
                <div className="alert alert-success" style={{ marginTop: 12 }}>
                  ✓ Success! Created {result.created}, Updated {result.updated} records.
                </div>
              )}

              <button
                className="btn btn-primary"
                style={{ width: '100%', justifyContent: 'center', marginTop: 14 }}
                onClick={handleUpload}
                disabled={!file || loading}
              >
                {loading
                  ? <><span className="spinner" style={{ width: 16, height: 16 }} /> Processing...</>
                  : '↑ Upload Records'}
              </button>
            </div>
          </div>

          {/* Format guide card */}
          <div className="card">
            <div className="card-title">CSV Format Guide</div>
            <p style={{ fontSize: 13, color: 'var(--text-muted)', marginBottom: 14 }}>
              Your CSV must include all of the following columns:
            </p>

            {requiredFields.map(r => (
              <div className="metric-row" key={r.col}>
                <div>
                  <span style={{ fontFamily: 'var(--mono)', fontSize: 12, color: 'var(--accent)' }}>{r.col}</span>
                  <span style={{ color: 'var(--text-muted)', fontSize: 12, marginLeft: 8 }}>{r.note}</span>
                </div>
                <span style={{ fontFamily: 'var(--mono)', fontSize: 12, color: 'var(--text-muted)' }}>{r.ex}</span>
              </div>
            ))}

            <div className="divider" style={{ margin: '16px 0' }} />

            {/* Dept values callout */}
            <div style={{ marginBottom: 10 }}>
              <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--text)' }}>Valid dept values</span>
              <div style={{ display: 'flex', gap: 6, marginTop: 6, flexWrap: 'wrap' }}>
                {['CS', 'EE', 'ME', 'BBA', 'IT', 'CIVIL', 'MECH'].map(d => (
                  <span key={d} className="tag" style={{ fontFamily: 'var(--mono)', fontSize: 11 }}>{d}</span>
                ))}
              </div>
            </div>

            {/* enrolled_subjects note */}
            <div style={{ marginBottom: 10 }}>
              <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--text)' }}>enrolled_subjects format</span>
              <p style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 4 }}>
                Separate multiple subject codes with a semicolon <code style={{ fontFamily: 'var(--mono)', background: 'var(--surface-2)', padding: '1px 4px', borderRadius: 3 }}>;</code> or pipe <code style={{ fontFamily: 'var(--mono)', background: 'var(--surface-2)', padding: '1px 4px', borderRadius: 3 }}>|</code>.
                Example: <span style={{ fontFamily: 'var(--mono)', fontSize: 11 }}>CS301;CS302;CS303</span>
              </p>
            </div>

            <div className="divider" style={{ margin: '14px 0' }} />

            {/* Optional extended fields */}
            <div style={{ marginBottom: 8 }}>
              <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--text)' }}>
                Optional columns <span style={{ fontWeight: 400, color: 'var(--text-muted)' }}>(improve ML model accuracy)</span>
              </span>
            </div>
            {[
              { col: 'age',                    note: 'Number (16–40)' },
              { col: 'gender',                 note: '0 = female, 1 = male' },
              { col: 'year_of_study',          note: 'Number (1–4)' },
              { col: 'sem1_grade',             note: 'Number (0–10)' },
              { col: 'sem2_grade',             note: 'Number (0–10)' },
              { col: 'admission_grade',        note: 'Number (0–10)' },
              { col: 'family_income_level',    note: 'low | medium | high' },
              { col: 'parent_education_level', note: 'none | high_school | bachelor | master | phd' },
              { col: 'scholarship_holder',     note: '0 or 1' },
              { col: 'fees_paid_on_time',      note: '0 or 1' },
              { col: 'is_debtor',              note: '0 or 1' },
              { col: 'internet_access',        note: '0 or 1' },
              { col: 'hometown_type',          note: '0 = urban, 1 = rural' },
              { col: 'travel_time',            note: 'Minutes (0–180)' },
              { col: 'study_hours_per_week',   note: 'Number (0–80)' },
              { col: 'sleep_hours',            note: 'Number (0–12)' },
              { col: 'motivation_level',       note: 'Number (0–10)' },
              { col: 'social_media_hours',     note: 'Number (0–16)' },
              { col: 'going_out_frequency',    note: 'Number (0–7)' },
              { col: 'exercise_frequency',     note: 'Number (0–7)' },
              { col: 'extracurricular',        note: '0 or 1' },
              { col: 'part_time_job',          note: '0 or 1' },
              { col: 'stress_level',           note: 'Number (0–10)' },
              { col: 'anxiety_score',          note: 'Number (0–10)' },
              { col: 'depression_score',       note: 'Number (0–10)' },
              { col: 'health_rating',          note: 'Number (0–10)' },
              { col: 'assignment_completion',   note: 'Number (0–100), % of assignments done' },
              { col: 'semester_label',          note: 'e.g. Spring 2025 (text)' },
              { col: 'feedback_text',           note: 'Student feedback (free text)' },
              { col: 'survey_text',             note: 'Survey response (free text)' },
              { col: 'counselor_notes',         note: 'Counselor notes (free text)' },
            ].map(r => (
              <div key={r.col} style={{
                display: 'flex', justifyContent: 'space-between',
                padding: '4px 0', borderBottom: '1px solid var(--border)', fontSize: 12
              }}>
                <span style={{ fontFamily: 'var(--mono)', color: 'var(--text-muted)' }}>{r.col}</span>
                <span style={{ color: 'var(--text-muted)' }}>{r.note}</span>
              </div>
            ))}

            <div className="alert alert-info" style={{ marginTop: 12, fontSize: 12 }}>
              Student login accounts are created automatically with default password: <strong>Student@123</strong>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}