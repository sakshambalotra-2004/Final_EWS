const express = require('express');
const router  = express.Router();
const { protect, authorize } = require('../middleware/auth');
const Student      = require('../models/Student');
const Subject      = require('../models/Subject');
const Marks        = require('../models/Marks');
const { Prediction, PredictionRun } = require('../models/Prediction');
const Intervention = require('../models/Intervention');
const audit        = require('../utils/audit');

router.use(protect, authorize('counselor'));

// ============================
// Helper — HTTP fetch (avoids node-fetch ESM issues)
// ============================
const http  = require('http');
const https = require('https');

function httpPost(url, data) {
  return new Promise((resolve, reject) => {
    const body    = JSON.stringify(data);
    const parsed  = new URL(url);
    const lib     = parsed.protocol === 'https:' ? https : http;
    const options = {
      hostname: parsed.hostname,
      port:     parsed.port,
      path:     parsed.pathname,
      method:   'POST',
      headers:  {
        'Content-Type':   'application/json',
        'Content-Length': Buffer.byteLength(body)
      }
    };
    const req = lib.request(options, res => {
      let raw = '';
      res.on('data', chunk => raw += chunk);
      res.on('end', () => {
        try { resolve(JSON.parse(raw)); }
        catch (e) { reject(new Error(`Invalid JSON from ML API: ${raw}`)); }
      });
    });
    req.on('error', reject);
    req.setTimeout(30000, () => { req.destroy(); reject(new Error('ML API timeout')); });
    req.write(body);
    req.end();
  });
}

// GET /api/counselor/data-status
router.get('/data-status', async (req, res) => {
  try {
    const dept     = req.user.dept;
    const subjects = await Subject.find({ dept }).populate('faculty_id', 'name email');
    const status   = [];

    for (const subj of subjects) {
      if (!subj.faculty_id) {
        status.push({ subject: subj, faculty: null, submitted: false, ca: false, midterm: false, attendance: false });
        continue;
      }
      const marks        = await Marks.find({ subject_code: subj.subject_code, faculty_id: subj.faculty_id._id });
      const hasCA        = marks.some(m => m.ca_marks?.total > 0);
      const hasMidterm   = marks.some(m => m.midterm_score > 0);
      const hasAttendance = marks.some(m => m.submitted_at != null);
      status.push({
        subject:    subj,
        faculty:    subj.faculty_id,
        ca:         hasCA,
        midterm:    hasMidterm,
        attendance: hasAttendance,
        submitted:  hasCA && hasMidterm && hasAttendance,
        count:      marks.length
      });
    }

    const unassignedCount  = subjects.filter(s => !s.faculty_id).length;
    const allFacultyIds    = [...new Set(
      subjects.filter(s => s.faculty_id != null).map(s => String(s.faculty_id._id))
    )];
    const submittedFacultyIds = allFacultyIds.filter(fid => {
      const theirSubjects = status.filter(s => s.faculty && String(s.faculty._id) === fid);
      return theirSubjects.length > 0 && theirSubjects.every(s => s.submitted);
    });

    const totalFaculty     = allFacultyIds.length;
    const submittedFaculty = submittedFacultyIds.length;

    res.json({
      subjects: status,
      totalFaculty,
      submittedFaculty,
      unassignedSubjects: unassignedCount,
      ready: unassignedCount === 0 && submittedFaculty >= totalFaculty && totalFaculty > 0,
      dept
    });
  } catch (err) {
    console.error('DATA-STATUS ERROR:', err);
    res.status(500).json({ message: err.message });
  }
});

// POST /api/counselor/predict
router.post('/predict', async (req, res) => {
  console.log('🔥 PREDICT route hit — dept:', req.user?.dept);
  try {
    const dept     = req.user.dept;
    const students = await Student.find({ dept });
    console.log(`Found ${students.length} students for dept: ${dept}`);

    if (students.length === 0) {
      await audit(req, 'PREDICTION', 'PREDICTION_RUN_FAILED', { dept }, 'FAILURE', 'No students found');
      return res.status(400).json({ message: `No students found for dept: ${dept}` });
    }

    // Aggregate features per student
    const studentFeatures = [];
    for (const student of students) {
      const marks = await Marks.find({ student_id: student.student_id });
      if (marks.length === 0) { console.warn(`No marks for student: ${student.student_id}`); continue; }

      const attendance_avg = marks.reduce((sum, m) => sum + (m.attendance_pct || 0), 0) / marks.length;
      const ca_avg = marks.reduce((sum, m) => {
        const pct = m.ca_marks?.max > 0 ? (m.ca_marks.total / m.ca_marks.max) * 100 : 0;
        return sum + pct;
      }, 0) / marks.length;
      const midterm_avg = marks.reduce((sum, m) => {
        const pct = m.midterm_max > 0 ? (m.midterm_score / m.midterm_max) * 100 : 0;
        return sum + pct;
      }, 0) / marks.length;
      const failed_subjects = Math.min(
        marks.filter(m => {
          const caPct  = m.ca_marks?.max > 0 ? (m.ca_marks.total / m.ca_marks.max) * 100 : 0;
          const midPct = m.midterm_max > 0 ? (m.midterm_score / m.midterm_max) * 100 : 0;
          return caPct < 40 || midPct < 40;
        }).length, 6
      );

      // Compute extra derived metrics (all as percentages to match ML training scale)
      const internal_marks_avg = marks.reduce((sum, m) => {
        const pct = m.ca_marks?.max > 0 ? (m.ca_marks.total / m.ca_marks.max) * 100 : 0;
        return sum + pct;
      }, 0) / marks.length;  // now a % like ca_avg
      const external_marks_avg = marks.reduce((sum, m) => {
        const pct = m.midterm_max > 0 ? (m.midterm_score / m.midterm_max) * 100 : 0;
        return sum + pct;
      }, 0) / marks.length;  // now a % like midterm_avg
      // Estimate absences assuming ~90 total classes per semester across all subjects
      const TOTAL_CLASSES_PER_SUBJECT = 90;
      const absences_count = marks.reduce((sum, m) => {
        const missed = Math.round(TOTAL_CLASSES_PER_SUBJECT * (1 - (m.attendance_pct || 0) / 100));
        return sum + missed;
      }, 0);

      studentFeatures.push({
        student_id:     student.student_id,

        // ── Core computed from Marks ───────────────────────────────────
        attendance_avg:      Math.round(attendance_avg),
        ca_avg:              Math.round(ca_avg),
        midterm_avg:         Math.round(midterm_avg),
        past_cgpa:           student.past_cgpa,
        failed_subjects,
        semester:            student.semester,

        // ── Extended computed from Marks ───────────────────────────────
        internal_marks_avg:  Math.round(internal_marks_avg),
        external_marks_avg:  Math.round(external_marks_avg),
        attendance_pct:      Math.round(attendance_avg),
        ca_avg_pct:          Math.round(ca_avg),
        midterm_avg_pct:     Math.round(midterm_avg),
        attendance_avg_pct:  Math.round(attendance_avg),
        absences_count,

        // ── From Student record (all optional — default to neutral) ────
        cgpa:                    student.past_cgpa,
        age:                     student.age,
        gender:                  student.gender,
        year_of_study:           student.year_of_study,
        sem1_grade:              student.sem1_grade,
        sem2_grade:              student.sem2_grade,
        admission_grade:         student.admission_grade,
        family_income_level:     student.family_income_level,
        parent_education_level:  student.parent_education_level,
        scholarship_holder:      student.scholarship_holder,
        fees_paid_on_time:       student.fees_paid_on_time,
        is_debtor:               student.is_debtor,
        internet_access:         student.internet_access,
        hometown_type:           student.hometown_type,
        travel_time:             student.travel_time,
        study_hours_per_week:    student.study_hours_per_week,
        sleep_hours:             student.sleep_hours,
        motivation_level:        student.motivation_level,
        social_media_hours:      student.social_media_hours,
        going_out_frequency:     student.going_out_frequency,
        exercise_frequency:      student.exercise_frequency,
        extracurricular:         student.extracurricular,
        part_time_job:           student.part_time_job,
        stress_level:            student.stress_level,
        anxiety_score:           student.anxiety_score,
        depression_score:        student.depression_score,
        health_rating:           student.health_rating,

        // ── New fields from Student record ────────────────────────────
        assignment_completion:   student.assignment_completion,
      });
    }

    console.log(`Built features for ${studentFeatures.length} students`);

    if (studentFeatures.length === 0) {
      await audit(req, 'PREDICTION', 'PREDICTION_RUN_FAILED', { dept }, 'FAILURE', 'No marks data found for any student');
      return res.status(400).json({
        message: `No marks data found for any student in dept ${dept}. Please ensure faculty have uploaded CA marks, midterm scores, and attendance before running predictions.`
      });
    }

    // Warn about students skipped due to missing marks (informational only — don't abort)
    const skippedCount = students.length - studentFeatures.length;
    if (skippedCount > 0) {
      console.warn(`⚠️  Skipped ${skippedCount} student(s) with no marks data — predictions will run for ${studentFeatures.length} student(s).`);
    }

    // Call ML API (batch)
    let predictions  = [];
    let usedFallback = false;
    const ML_URL     = `${process.env.ML_API_URL || 'http://localhost:5001'}/api/predict/batch`;

    try {
      console.log(`Calling ML API: ${ML_URL}`);
      const mlData = await httpPost(ML_URL, { students: studentFeatures });
      console.log('ML API raw response:', JSON.stringify(mlData).slice(0, 300));

      if (Array.isArray(mlData)) {
        predictions = mlData;
      } else if (mlData && Array.isArray(mlData.results)) {
        predictions = mlData.results;
      } else if (mlData && Array.isArray(mlData.predictions)) {
        predictions = mlData.predictions;
      } else {
        console.warn('ML API returned unexpected shape, using fallback. Full response:', JSON.stringify(mlData));
        throw new Error('Unexpected ML API response shape');
      }
      console.log(`ML API returned ${predictions.length} predictions`);
    } catch (mlErr) {
      console.warn('ML API unavailable or bad response, using fallback scoring:', mlErr.message);
      usedFallback = true;
      predictions  = studentFeatures.map(f => {
        const riskScore = computeRiskScore(f);
        return {
          student_id: f.student_id,
          risk:       riskScore >= 70 ? 'high' : riskScore >= 40 ? 'medium' : 'low',
          score:      riskScore,
          confidence: null   // fallback confidence is not meaningful
        };
      });
      console.log(`Fallback produced ${predictions.length} predictions`);
    }

    if (!Array.isArray(predictions) || predictions.length === 0) {
      await audit(req, 'PREDICTION', 'PREDICTION_RUN_FAILED', { dept }, 'FAILURE', 'No predictions returned');
      return res.status(400).json({ message: 'ML API returned no predictions' });
    }

    // Create prediction run
    const run = await PredictionRun.create({
      triggered_by:       req.user._id,
      dept,
      students_processed: predictions.length,
      high_count:         predictions.filter(p => p.risk === 'high').length,
      medium_count:       predictions.filter(p => p.risk === 'medium').length,
      low_count:          predictions.filter(p => p.risk === 'low').length,
      model_accuracy:     0.939
    });

    // Store individual predictions
    const featureMap = {};
    studentFeatures.forEach(f => { featureMap[f.student_id] = f; });

    for (const pred of predictions) {
      const features = featureMap[pred.student_id];
      await Prediction.findOneAndUpdate(
        { student_id: pred.student_id },
        {
          student_id:    pred.student_id,
          run_id:        run._id,
          risk_level:    pred.risk,
          risk_score:    pred.score,
          features_used: {
            attendance_avg:       features?.attendance_avg,
            ca_avg:               features?.ca_avg,
            midterm_avg:          features?.midterm_avg,
            past_cgpa:            features?.past_cgpa,
            failed_subjects:      features?.failed_subjects,
            semester:             features?.semester,
            assignment_completion: features?.assignment_completion,
            stress_level:         features?.stress_level,
            anxiety_score:        features?.anxiety_score,
            depression_score:     features?.depression_score,
            motivation_level:     features?.motivation_level,
            sleep_hours:          features?.sleep_hours,
            study_hours_per_week: features?.study_hours_per_week,
            health_rating:        features?.health_rating
          },
          model_version: 'rf-lr-v2.0',
          created_at:    new Date()
        },
        { upsert: true, new: true }
      );
    }

    // Audit log the prediction run
    await audit(req, 'PREDICTION', 'PREDICTION_RUN', {
      dept,
      run_id:             run._id,
      students_processed: predictions.length,
      high_count:         run.high_count,
      medium_count:       run.medium_count,
      low_count:          run.low_count,
      used_fallback:      usedFallback
    });

    console.log(`✅ Prediction complete — high: ${run.high_count}, medium: ${run.medium_count}, low: ${run.low_count}`);

    res.json({
      message:            'Prediction complete',
      run_id:             run._id,
      dept,
      students_processed: predictions.length,
      students_skipped:   students.length - studentFeatures.length,
      high:               run.high_count,
      medium:             run.medium_count,
      low:                run.low_count
    });
  } catch (err) {
    console.error('PREDICT ERROR:', err);
    await audit(req, 'PREDICTION', 'PREDICTION_RUN_FAILED', { dept: req.user?.dept }, 'FAILURE', err.message);
    res.status(500).json({ message: err.message });
  }
});

// Local fallback risk computation
function computeRiskScore(f) {
  let score = 0;

  // Academic performance (60 pts max)
  if (f.attendance_avg < 60)              score += 20;
  else if (f.attendance_avg < 75)         score += 10;
  if (f.ca_avg < 40)                      score += 15;
  else if (f.ca_avg < 55)                 score += 7;
  if (f.midterm_avg < 40)                 score += 15;
  else if (f.midterm_avg < 55)            score += 7;
  if (f.past_cgpa < 5.0)                  score += 10;
  else if (f.past_cgpa < 6.0)             score += 5;

  // Assignment completion (10 pts)
  const ac = f.assignment_completion ?? f.ca_avg ?? 50;
  if (ac < 40)                            score += 10;
  else if (ac < 60)                       score += 5;

  // Mental health / lifestyle (30 pts max)
  const stress  = f.stress_level     ?? 5;
  const anxiety = f.anxiety_score    ?? 5;
  const depress = f.depression_score ?? 5;
  const motiv   = f.motivation_level ?? 5;
  const sleep   = f.sleep_hours      ?? 7;
  const study   = f.study_hours_per_week ?? 10;

  if (stress  > 7)  score += 6; else if (stress  > 5) score += 3;
  if (anxiety > 7)  score += 6; else if (anxiety > 5) score += 3;
  if (depress > 7)  score += 6; else if (depress > 5) score += 3;
  if (motiv   < 4)  score += 6; else if (motiv   < 6) score += 3;
  if (sleep   < 5)  score += 3; else if (sleep   < 6) score += 1;
  if (study   < 5)  score += 3; else if (study   < 8) score += 1;

  if (f.failed_subjects >= 2) score += 10;
  else if (f.failed_subjects >= 1) score += 5;

  return Math.min(score, 100);
}

// GET /api/counselor/predictions
router.get('/predictions', async (req, res) => {
  try {
    const dept     = req.user.dept;
    const students = await Student.find({ dept });
    const studentMap = {};
    students.forEach(s => { studentMap[s.student_id] = s; });

    const studentIds  = students.map(s => s.student_id);
    const predictions = await Prediction.find({ student_id: { $in: studentIds } }).sort({ created_at: -1 });

    const result = predictions.map(p => ({ ...p.toObject(), student: studentMap[p.student_id] || null }));
    res.json(result);
  } catch (err) {
    console.error('PREDICTIONS ERROR:', err);
    res.status(500).json({ message: err.message });
  }
});

// Diagnostic: GET /api/counselor/prediction/:id
// Tries to return a single prediction by prediction _id or student_id (useful for debugging overrides)
router.get('/prediction/:id', async (req, res) => {
  try {
    const id = req.params.id;
    const mongoose = require('mongoose');
    console.log('GET /api/counselor/prediction/:id called with', id);

    let pred = null;
    if (mongoose.Types.ObjectId.isValid(id)) {
      pred = await Prediction.findById(id);
      if (pred) return res.json({ foundBy: '_id', prediction: pred });
    }

    pred = await Prediction.findOne({ student_id: id });
    if (pred) return res.json({ foundBy: 'student_id', prediction: pred });

    return res.status(404).json({ message: 'Prediction not found (tried _id and student_id)', tried: { paramId: id } });
  } catch (err) {
    console.error('DIAGNOSTIC PREDICTION GET ERROR:', err);
    res.status(500).json({ message: err.message });
  }
});

// PUT /api/counselor/predictions/:id
// Allows counselor to override risk level and add remarks for a prediction
router.put('/predictions/:id', async (req, res) => {
  try {
    console.log('PUT /api/counselor/predictions/:id called with', { paramId: req.params.id, body: req.body, user: req.user?._id });
    const { counselor_risk_level, counselor_remarks } = req.body;
    const update = {
      'counselor_override.risk_level': counselor_risk_level || null,
      'counselor_override.remarks': counselor_remarks || '',
      'counselor_override.counselor_id': req.user._id,
      'counselor_override.updated_at': new Date()
    };

    // Try by ObjectId first; if not found, attempt to match by student_id (in case front-end passed a student id)
    let pred = null;
    const id = req.params.id;
    const mongoose = require('mongoose');
    if (mongoose.Types.ObjectId.isValid(id)) {
      console.log('Param looks like ObjectId, trying findByIdAndUpdate with id=', id);
      pred = await Prediction.findByIdAndUpdate(id, { $set: update }, { new: true });
      if (pred) console.log('Matched prediction by _id:', pred._id.toString());
    }
    if (!pred) {
      console.log('Trying fallback: findOneAndUpdate by student_id using param id=', id);
      pred = await Prediction.findOneAndUpdate({ student_id: id }, { $set: update }, { new: true });
      if (pred) console.log('Matched prediction by student_id (param):', pred._id.toString());
    }

    // As a last resort, check body fields if provided (prediction_id or student_id)
    if (!pred && req.body?.prediction_id) {
      const pid = req.body.prediction_id;
      console.log('Trying fallback: prediction_id in body=', pid);
      if (mongoose.Types.ObjectId.isValid(pid)) {
        pred = await Prediction.findByIdAndUpdate(pid, { $set: update }, { new: true });
        if (pred) console.log('Matched prediction by prediction_id (body):', pred._id.toString());
      }
    }
    if (!pred && req.body?.student_id) {
      console.log('Trying fallback: student_id in body=', req.body.student_id);
      pred = await Prediction.findOneAndUpdate({ student_id: req.body.student_id }, { $set: update }, { new: true });
      if (pred) console.log('Matched prediction by student_id (body):', pred._id.toString());
    }

    if (!pred) {
      console.warn('Prediction override failed: no matching prediction for param/body', { paramId: req.params.id, body: req.body });
      return res.status(404).json({ message: 'Prediction not found (tried _id, student_id, and body fields)', tried: { paramId: req.params.id, body: req.body } });
    }

    await audit(req, 'PREDICTION', 'PREDICTION_COUNSELOR_OVERRIDE', {
      prediction_id: req.params.id,
      student_id: pred.student_id,
      counselor_risk_level
    });

    res.json(pred);
  } catch (err) {
    console.error('PREDICTION OVERRIDE ERROR:', err);
    await audit(req, 'PREDICTION', 'PREDICTION_COUNSELOR_OVERRIDE_FAILED', { prediction_id: req.params.id }, 'FAILURE', err.message);
    res.status(500).json({ message: err.message });
  }
});

// GET /api/counselor/students
router.get('/students', async (req, res) => {
  try {
    const dept       = req.user.dept;
    const students   = await Student.find({ dept });
    const studentIds = students.map(s => s.student_id);

    const latestPreds = await Prediction.find({ student_id: { $in: studentIds } }).sort({ created_at: -1 });
    const predMap     = {};
    latestPreds.forEach(p => { if (!predMap[p.student_id]) predMap[p.student_id] = p; });

    const result = students.map(s => ({ ...s.toObject(), prediction: predMap[s.student_id] || null }));
    res.json(result);
  } catch (err) {
    console.error('STUDENTS ERROR:', err);
    res.status(500).json({ message: err.message });
  }
});

// POST /api/counselor/interventions
router.post('/interventions', async (req, res) => {
  try {
    const { student_id, type, notes, scheduled_date } = req.body;
    const intervention = await Intervention.create({
      student_id, type, notes, scheduled_date,
      counselor_id: req.user._id
    });

    await audit(req, 'INTERVENTION', 'INTERVENTION_CREATED', {
      intervention_id: intervention._id,
      student_id,
      type,
      scheduled_date
    });

    res.status(201).json(intervention);
  } catch (err) {
    console.error('INTERVENTION CREATE ERROR:', err);
    await audit(req, 'INTERVENTION', 'INTERVENTION_CREATE_FAILED', { student_id: req.body?.student_id }, 'FAILURE', err.message);
    res.status(500).json({ message: err.message });
  }
});

// GET /api/counselor/interventions
router.get('/interventions', async (req, res) => {
  try {
    const dept     = req.user.dept;
    const students = await Student.find({ dept });
    const studentMap = {};
    students.forEach(s => { studentMap[s.student_id] = s; });
    const studentIds = students.map(s => s.student_id);

    const interventions = await Intervention.find({ student_id: { $in: studentIds } })
      .populate('counselor_id', 'name email')
      .sort({ created_at: -1 });

    const result = interventions.map(i => ({ ...i.toObject(), student: studentMap[i.student_id] || null }));
    res.json(result);
  } catch (err) {
    console.error('INTERVENTIONS ERROR:', err);
    res.status(500).json({ message: err.message });
  }
});

// PUT /api/counselor/interventions/:id
router.put('/interventions/:id', async (req, res) => {
  try {
    const { status, notes, completed_date } = req.body;
    const intervention = await Intervention.findByIdAndUpdate(
      req.params.id,
      { status, notes, completed_date: status === 'Completed' ? new Date() : null },
      { new: true }
    );
    if (!intervention) return res.status(404).json({ message: 'Intervention not found' });

    await audit(req, 'INTERVENTION', 'INTERVENTION_UPDATED', {
      intervention_id: req.params.id,
      student_id:      intervention.student_id,
      new_status:      status
    });

    res.json(intervention);
  } catch (err) {
    console.error('INTERVENTION UPDATE ERROR:', err);
    await audit(req, 'INTERVENTION', 'INTERVENTION_UPDATE_FAILED', { intervention_id: req.params.id }, 'FAILURE', err.message);
    res.status(500).json({ message: err.message });
  }
});

module.exports = router;