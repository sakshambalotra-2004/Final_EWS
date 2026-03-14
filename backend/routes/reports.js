const express = require('express');
const router = express.Router();
const { protect, authorize } = require('../middleware/auth');

const ChatSession = require('../models/ChatSession');
const Intervention = require('../models/Intervention');
const { Prediction } = require('../models/Prediction');
const Student = require('../models/Student');

function toCSV(rows, headers) {
  const esc = v => {
    if (v === null || v === undefined) return '';
    const s = String(v).replace(/"/g, '""');
    return `"${s}"`;
  };
  const lines = [];
  lines.push(headers.map(h => esc(h)).join(','));
  rows.forEach(r => {
    const line = headers.map(h => esc(r[h]));
    lines.push(line.join(','));
  });
  return lines.join('\n');
}

// GET /api/reports/counselor-sessions?format=csv
router.get('/counselor-sessions', protect, async (req, res) => {
  try {
    const { format, start, end, include_transcript, only_manual } = req.query;
    const q = {};
    if (req.user.role === 'counselor') q.counselor_id = req.user._id;

    // Date range filter applies to started_at
    if (start || end) {
      q.started_at = {};
      if (start) q.started_at.$gte = new Date(start);
      if (end) q.started_at.$lte = new Date(end);
    }

    const sessions = await ChatSession.find(q)
      .sort({ started_at: -1 })
      .limit(5000)
      .populate('counselor_id', 'name')
      .lean();

    let filtered = sessions;
    if (only_manual === '1') {
      filtered = sessions.filter(s => s.summary && s.summary.manual && s.summary.manual.text);
    }

    const includeTranscript = include_transcript === '1';

    const out = filtered.map(s => {
      const base = {
        session_id: s._id,
        student_id: s.student_id,
        student_user_id: s.student_user_id || '',
        counselor_id: s.counselor_id?._id || '',
        counselor_name: s.counselor_id?.name || '',
        started_at: s.started_at ? new Date(s.started_at).toISOString() : '',
        ended_at: s.ended_at ? new Date(s.ended_at).toISOString() : '',
        generated_by: s.summary?.generated_by || '',
        generated_at: s.summary?.generated_at ? new Date(s.summary.generated_at).toISOString() : '',
        manual_text: s.summary?.manual?.text || '',
        ai_overall_summary: s.summary?.overall_summary || '',
        transcript_chars: s.summary?.transcript ? s.summary.transcript.length : 0
      };
      if (includeTranscript) {
        // cap transcript to 20k characters to avoid huge CSVs
        base.transcript = s.summary?.transcript ? String(s.summary.transcript).slice(0, 20000) : '';
      }
      return base;
    });

    if (format === 'csv') {
      const headers = ['session_id','student_id','student_user_id','counselor_id','counselor_name','started_at','ended_at','generated_by','generated_at','manual_text','ai_overall_summary','transcript_chars'];
      if (includeTranscript) headers.push('transcript');
      const csv = toCSV(out, headers);
      res.setHeader('Content-Type', 'text/csv');
      res.setHeader('Content-Disposition', `attachment; filename="counselor_sessions_${Date.now()}.csv"`);
      return res.send(csv);
    }

    res.json(out);
  } catch (err) {
    console.error('reports:counselor-sessions', err);
    res.status(500).json({ message: 'Server error' });
  }
});

// GET /api/reports/interventions?format=csv
router.get('/interventions', protect, async (req, res) => {
  try {
    const { format, start, end } = req.query;
    const q = {};
    if (req.user.role === 'counselor') q.counselor_id = req.user._id;
    if (start || end) {
      q.created_at = {};
      if (start) q.created_at.$gte = new Date(start);
      if (end) q.created_at.$lte = new Date(end);
    }

    const items = await Intervention.find(q).sort({ created_at: -1 }).limit(5000).populate('counselor_id', 'name').lean();
    const out = items.map(i => ({
      id: i._id,
      student_id: i.student_id,
      counselor_id: i.counselor_id?._id || '',
      counselor_name: i.counselor_id?.name || '',
      type: i.type,
      status: i.status,
      notes: i.notes || '',
      scheduled_date: i.scheduled_date ? new Date(i.scheduled_date).toISOString() : '',
      completed_date: i.completed_date ? new Date(i.completed_date).toISOString() : '',
      created_at: i.created_at ? new Date(i.created_at).toISOString() : ''
    }));

    if (format === 'csv') {
      const headers = ['id','student_id','counselor_id','counselor_name','type','status','notes','scheduled_date','completed_date','created_at'];
      const csv = toCSV(out, headers);
      res.setHeader('Content-Type', 'text/csv');
      res.setHeader('Content-Disposition', `attachment; filename="interventions_${Date.now()}.csv"`);
      return res.send(csv);
    }

    res.json(out);
  } catch (err) {
    console.error('reports:interventions', err);
    res.status(500).json({ message: 'Server error' });
  }
});

// GET /api/reports/predictions?risk=high&format=csv
router.get('/predictions', protect, async (req, res) => {
  try {
    const { risk, format, start, end, q: query } = req.query;
    const q = {};
    if (risk) q.risk_level = risk;
    if (start || end) {
      q.created_at = {};
      if (start) q.created_at.$gte = new Date(start);
      if (end) q.created_at.$lte = new Date(end);
    }

    const rows = await Prediction.find(q).sort({ created_at: -1 }).limit(5000).lean();

    // Resolve student names for better UX
    const studentIds = Array.from(new Set(rows.map(r => r.student_id).filter(Boolean)));
    const students = await Student.find({ student_id: { $in: studentIds } }).lean();
    const studentMap = {};
    students.forEach(s => { studentMap[s.student_id] = s; });

    let out = rows.map(p => ({
      id: p._id,
      student_id: p.student_id,
      student_name: studentMap[p.student_id]?.name || '',
      risk_level: p.risk_level,
      risk_score: p.risk_score,
      counselor_override_level: p.counselor_override?.risk_level || '',
      counselor_override_remarks: p.counselor_override?.remarks || '',
      created_at: p.created_at ? new Date(p.created_at).toISOString() : ''
    }));

    // Server-side search by student_id or student_name
    if (query) {
      const ql = String(query).toLowerCase();
      out = out.filter(r => (r.student_id && r.student_id.toLowerCase().includes(ql)) || (r.student_name && r.student_name.toLowerCase().includes(ql)));
    }

    if (format === 'csv') {
      const headers = ['student_id','student_name','risk_level','risk_score','counselor_override_level','counselor_override_remarks','created_at'];
      const csv = toCSV(out, headers);
      res.setHeader('Content-Type', 'text/csv');
      res.setHeader('Content-Disposition', `attachment; filename="predictions_${Date.now()}.csv"`);
      return res.send(csv);
    }

    res.json(out);
  } catch (err) {
    console.error('reports:predictions', err);
    res.status(500).json({ message: 'Server error' });
  }
});

  // PUT /api/reports/session/:id  -- update manual summary
  router.put('/session/:id', protect, async (req, res) => {
    try {
      const { id } = req.params;
      const { text } = req.body;
      if (!text) return res.status(400).json({ message: 'text is required' });

      const session = await ChatSession.findById(id);
      if (!session) return res.status(404).json({ message: 'Session not found' });

      // Only counselors or admins can set manual summary
      if (!['counselor', 'admin'].includes(req.user.role)) {
        return res.status(403).json({ message: 'Not authorized' });
      }

      session.summary = session.summary || {};
      session.summary.manual = {
        text: String(text).slice(0, 20000),
        counselor_id: req.user._id,
        counselor_name: req.user.name || req.user.email || '',
        created_at: new Date()
      };
      await session.save();
      res.json({ ok: true, session_id: session._id, manual: session.summary.manual });
    } catch (err) {
      console.error('reports:update-session', err);
      res.status(500).json({ message: 'Server error' });
    }
  });

  // PUT /api/reports/intervention/:id -- update intervention fields (notes/status/dates)
  router.put('/intervention/:id', protect, async (req, res) => {
    try {
      const { id } = req.params;
      const { notes, status, scheduled_date, completed_date } = req.body;
      if (!['counselor', 'admin'].includes(req.user.role)) {
        return res.status(403).json({ message: 'Not authorized' });
      }
      const intervention = await Intervention.findById(id);
      if (!intervention) return res.status(404).json({ message: 'Intervention not found' });

      if (notes !== undefined) intervention.notes = String(notes);
      if (status !== undefined) intervention.status = status;
      if (scheduled_date !== undefined) intervention.scheduled_date = scheduled_date ? new Date(scheduled_date) : null;
      if (completed_date !== undefined) intervention.completed_date = completed_date ? new Date(completed_date) : null;
      await intervention.save();
      res.json({ ok: true, intervention });
    } catch (err) {
      console.error('reports:update-intervention', err);
      res.status(500).json({ message: 'Server error' });
    }
  });

  // PUT /api/reports/prediction/:id -- update counselor override
  router.put('/prediction/:id', protect, async (req, res) => {
    try {
      const { id } = req.params;
      const { risk_level, remarks } = req.body;
      if (!['counselor', 'admin'].includes(req.user.role)) {
        return res.status(403).json({ message: 'Not authorized' });
      }
      const pred = await Prediction.findById(id);
      if (!pred) return res.status(404).json({ message: 'Prediction not found' });

      pred.counselor_override = pred.counselor_override || {};
      if (risk_level !== undefined) pred.counselor_override.risk_level = risk_level;
      if (remarks !== undefined) pred.counselor_override.remarks = String(remarks);
      pred.counselor_override.counselor_id = req.user._id;
      pred.counselor_override.updated_at = new Date();
      await pred.save();
      res.json({ ok: true, prediction: pred });
    } catch (err) {
      console.error('reports:update-prediction', err);
      res.status(500).json({ message: 'Server error' });
    }
  });

module.exports = router;
