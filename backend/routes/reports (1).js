// ============================================================
// backend/routes/reports.js
// Add to server.js: app.use('/api/reports', require('./routes/reports'));
// ============================================================

const express = require('express');
const router  = express.Router();
const { protect, authorize } = require('../middleware/auth');
const Student      = require('../models/Student');
const Marks        = require('../models/Marks');
const Subject      = require('../models/Subject');
const User         = require('../models/User');
const { Prediction, PredictionRun } = require('../models/Prediction');
const Intervention = require('../models/Intervention');
const ChatSession  = require('../models/ChatSession');

// ============================================================
// COUNSELOR REPORT — GET /api/reports/counselor
// Returns students split into 3 risk categories + analytics
// ============================================================
router.get('/counselor', protect, authorize('counselor'), async (req, res) => {
  try {
    const dept     = req.user.dept;
    const students = await Student.find({ dept });
    const ids      = students.map(s => s.student_id);
    const sMap     = {};
    students.forEach(s => { sMap[s.student_id] = s; });

    // Latest prediction per student
    const allPreds = await Prediction.find({ student_id: { $in: ids } }).sort({ created_at: -1 });
    const predMap  = {};
    allPreds.forEach(p => { if (!predMap[p.student_id]) predMap[p.student_id] = p; });

    // Marks per student
    const allMarks = await Marks.find({ student_id: { $in: ids } });
    const marksMap = {};
    allMarks.forEach(m => {
      if (!marksMap[m.student_id]) marksMap[m.student_id] = [];
      marksMap[m.student_id].push(m);
    });

    // Interventions count per student
    const interventions = await Intervention.find({ student_id: { $in: ids } });
    const intMap = {};
    interventions.forEach(i => {
      intMap[i.student_id] = (intMap[i.student_id] || 0) + 1;
    });

    // Build enriched student list
    const enriched = students.map(s => {
      const pred   = predMap[s.student_id];
      const marks  = marksMap[s.student_id] || [];
      const attAvg = marks.length
        ? marks.reduce((sum, m) => sum + (m.attendance_pct || 0), 0) / marks.length
        : null;
      const caAvg  = marks.length
        ? marks.reduce((sum, m) => {
            const pct = m.ca_marks?.max > 0 ? (m.ca_marks.total / m.ca_marks.max) * 100 : 0;
            return sum + pct;
          }, 0) / marks.length
        : null;
      const midAvg = marks.length
        ? marks.reduce((sum, m) => {
            const pct = m.midterm_max > 0 ? (m.midterm_score / m.midterm_max) * 100 : 0;
            return sum + pct;
          }, 0) / marks.length
        : null;
      const failedSubjects = marks.filter(m => {
        const caPct  = m.ca_marks?.max > 0 ? (m.ca_marks.total / m.ca_marks.max) * 100 : 0;
        const midPct = m.midterm_max > 0 ? (m.midterm_score / m.midterm_max) * 100 : 0;
        return caPct < 40 || midPct < 40;
      }).length;

      return {
        student_id:       s.student_id,
        name:             s.name,
        email:            s.email,
        dept:             s.dept,
        semester:         s.semester,
        past_cgpa:        s.past_cgpa,
        risk_level:       pred?.risk_level || 'unknown',
        risk_score:       pred?.risk_score || null,
        predicted_at:     pred?.created_at || null,
        attendance_avg:   attAvg ? Math.round(attAvg) : null,
        ca_avg:           caAvg  ? Math.round(caAvg)  : null,
        midterm_avg:      midAvg ? Math.round(midAvg) : null,
        failed_subjects:  failedSubjects,
        interventions:    intMap[s.student_id] || 0,
        stress_level:     s.stress_level,
        motivation_level: s.motivation_level,
        marks_count:      marks.length,
      };
    });

    // Split into 3 categories
    const high   = enriched.filter(s => s.risk_level === 'high').sort((a, b) => (b.risk_score || 0) - (a.risk_score || 0));
    const medium = enriched.filter(s => s.risk_level === 'medium').sort((a, b) => (b.risk_score || 0) - (a.risk_score || 0));
    const low    = enriched.filter(s => s.risk_level === 'low').sort((a, b) => (b.risk_score || 0) - (a.risk_score || 0));

    // Summary analytics
    const withPred   = enriched.filter(s => s.risk_level !== 'unknown');
    const avgAttAll  = enriched.filter(s => s.attendance_avg !== null);
    const avgAttVal  = avgAttAll.length ? avgAttAll.reduce((s, x) => s + x.attendance_avg, 0) / avgAttAll.length : 0;
    const avgCaAll   = enriched.filter(s => s.ca_avg !== null);
    const avgCaVal   = avgCaAll.length ? avgCaAll.reduce((s, x) => s + x.ca_avg, 0) / avgCaAll.length : 0;
    const avgMidAll  = enriched.filter(s => s.midterm_avg !== null);
    const avgMidVal  = avgMidAll.length ? avgMidAll.reduce((s, x) => s + x.midterm_avg, 0) / avgMidAll.length : 0;

    // Latest prediction run info
    const latestRun = await PredictionRun.findOne({ dept }).sort({ created_at: -1 });

    res.json({
      dept,
      generated_at: new Date(),
      total_students: students.length,
      predicted_students: withPred.length,
      last_run: latestRun || null,
      summary: {
        high:   high.length,
        medium: medium.length,
        low:    low.length,
        avg_attendance: Math.round(avgAttVal),
        avg_ca:         Math.round(avgCaVal),
        avg_midterm:    Math.round(avgMidVal),
        total_interventions: interventions.length,
      },
      categories: { high, medium, low },
    });
  } catch (err) {
    console.error('COUNSELOR REPORT ERROR:', err);
    res.status(500).json({ message: err.message });
  }
});


// ============================================================
// ADMIN REPORT — GET /api/reports/admin
// System-wide analytics across all depts
// ============================================================
router.get('/admin', protect, authorize('admin'), async (req, res) => {
  try {
    const [students, users, subjects, allPreds, runs, interventions] = await Promise.all([
      Student.find({}),
      User.find({ role: { $in: ['counselor', 'faculty', 'student'] } }),
      Subject.find({}).populate('faculty_id', 'name'),
      Prediction.find({}).sort({ created_at: -1 }),
      PredictionRun.find({}).sort({ created_at: -1 }).limit(10),
      Intervention.find({}),
    ]);

    // Latest prediction per student
    const predMap = {};
    allPreds.forEach(p => { if (!predMap[p.student_id]) predMap[p.student_id] = p; });

    // Risk breakdown by dept
    const deptStats = {};
    students.forEach(s => {
      if (!deptStats[s.dept]) deptStats[s.dept] = { dept: s.dept, total: 0, high: 0, medium: 0, low: 0, unpredicted: 0 };
      deptStats[s.dept].total++;
      const pred = predMap[s.student_id];
      if (pred) {
        deptStats[s.dept][pred.risk_level]++;
      } else {
        deptStats[s.dept].unpredicted++;
      }
    });

    // Overall risk breakdown
    const riskBreakdown = { high: 0, medium: 0, low: 0 };
    Object.values(predMap).forEach(p => { riskBreakdown[p.risk_level] = (riskBreakdown[p.risk_level] || 0) + 1; });

    // User counts
    const userCounts = { counselor: 0, faculty: 0, student: 0 };
    users.forEach(u => { userCounts[u.role]++; });

    // Intervention stats
    const intByStatus = { Pending: 0, 'In Progress': 0, Completed: 0, Cancelled: 0 };
    interventions.forEach(i => { intByStatus[i.status] = (intByStatus[i.status] || 0) + 1; });

    // Semester distribution
    const semDist = {};
    students.forEach(s => {
      const key = `Sem ${s.semester}`;
      semDist[key] = (semDist[key] || 0) + 1;
    });

    // Dept-wise avg CGPA
    const cgpaByDept = {};
    students.forEach(s => {
      if (!cgpaByDept[s.dept]) cgpaByDept[s.dept] = [];
      cgpaByDept[s.dept].push(s.past_cgpa);
    });
    const avgCgpaByDept = Object.entries(cgpaByDept).map(([dept, vals]) => ({
      dept,
      avg_cgpa: parseFloat((vals.reduce((a, b) => a + b, 0) / vals.length).toFixed(2))
    }));

    // Faculty submission status (% subjects with marks uploaded)
    const allMarks = await Marks.find({});
    const subjWithMarks = new Set(allMarks.map(m => m.subject_code));
    const subjectsSubmitted = subjects.filter(s => subjWithMarks.has(s.subject_code)).length;

    res.json({
      generated_at: new Date(),
      totals: {
        students:      students.length,
        ...userCounts,
        subjects:      subjects.length,
        interventions: interventions.length,
        prediction_runs: runs.length,
      },
      risk_breakdown: riskBreakdown,
      dept_breakdown: Object.values(deptStats),
      intervention_status: intByStatus,
      semester_distribution: Object.entries(semDist).map(([sem, count]) => ({ sem, count })),
      avg_cgpa_by_dept: avgCgpaByDept,
      subjects_with_marks: { submitted: subjectsSubmitted, total: subjects.length },
      recent_runs: runs.slice(0, 5),
    });
  } catch (err) {
    console.error('ADMIN REPORT ERROR:', err);
    res.status(500).json({ message: err.message });
  }
});


// ============================================================
// FACULTY HIGH RISK — GET /api/reports/faculty/high-risk
// Faculty sees high/medium risk students in their subjects
// ============================================================
router.get('/faculty/high-risk', protect, authorize('faculty'), async (req, res) => {
  try {
    const subjects = await Subject.find({ faculty_id: req.user._id });
    if (subjects.length === 0) return res.json({ subjects: [] });

    const subjectCodes = subjects.map(s => s.subject_code);
    const result = [];

    for (const subject of subjects) {
      // Students enrolled in this subject
      const students = await Student.find({ enrolled_subjects: subject.subject_code });
      const ids = students.map(s => s.student_id);
      const sMap = {};
      students.forEach(s => { sMap[s.student_id] = s; });

      // Marks for this subject
      const marks = await Marks.find({ subject_code: subject.subject_code, student_id: { $in: ids } });
      const mMap  = {};
      marks.forEach(m => { mMap[m.student_id] = m; });

      // Latest predictions
      const preds = await Prediction.find({ student_id: { $in: ids } }).sort({ created_at: -1 });
      const predMap = {};
      preds.forEach(p => { if (!predMap[p.student_id]) predMap[p.student_id] = p; });

      const studentList = students.map(s => {
        const m    = mMap[s.student_id];
        const pred = predMap[s.student_id];
        const caPct  = m?.ca_marks?.max  > 0 ? Math.round((m.ca_marks.total / m.ca_marks.max) * 100) : null;
        const midPct = m?.midterm_max > 0 ? Math.round((m.midterm_score / m.midterm_max) * 100) : null;
        return {
          student_id:      s.student_id,
          name:            s.name,
          risk_level:      pred?.risk_level || 'unknown',
          risk_score:      pred?.risk_score || null,
          attendance_pct:  m?.attendance_pct ?? null,
          ca_pct:          caPct,
          midterm_pct:     midPct,
          past_cgpa:       s.past_cgpa,
          semester:        s.semester,
          // Flag: failing this specific subject
          at_risk_in_subject: (
            (m?.attendance_pct !== undefined && m.attendance_pct < 75) ||
            (caPct !== null && caPct < 40) ||
            (midPct !== null && midPct < 40)
          ),
        };
      });

      // Sort: high risk first, then medium, then by risk score desc
      const order = { high: 0, medium: 1, low: 2, unknown: 3 };
      studentList.sort((a, b) =>
        order[a.risk_level] - order[b.risk_level] || (b.risk_score || 0) - (a.risk_score || 0)
      );

      result.push({
        subject_code: subject.subject_code,
        subject_name: subject.subject_name,
        total_students: students.length,
        high_risk:   studentList.filter(s => s.risk_level === 'high').length,
        medium_risk: studentList.filter(s => s.risk_level === 'medium').length,
        at_risk_in_subject: studentList.filter(s => s.at_risk_in_subject).length,
        students: studentList,
      });
    }

    res.json({ subjects: result, generated_at: new Date() });
  } catch (err) {
    console.error('FACULTY HIGH RISK ERROR:', err);
    res.status(500).json({ message: err.message });
  }
});


module.exports = router;
