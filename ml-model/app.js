const express  = require('express');
const mongoose = require('mongoose');
require('dotenv').config();

const RFModel = require('./models/RFModel');

const app = express();
app.use(express.json());

// ============================================================
// Model State
// ============================================================

let MODEL = null;

async function loadActiveModel() {
  const doc = await RFModel.findOne({ is_active: true }).sort({ trained_at: -1 });
  if (!doc) throw new Error('No active RF model found. Run: node seed-model.js');

  MODEL = {
    featureNames:    doc.feature_names,
    means:           doc.scaler_mean,
    stds:            doc.scaler_std,
    coef:            doc.coef,
    intercept:       doc.intercept,
    classes:         doc.classes,
    classNames:      doc.class_names,
    familyIncomeMap: doc.family_income_map,
    parentEduMap:    doc.parent_edu_map,
    version:         doc.version,
    accuracy:        doc.training_accuracy,
  };

  console.log(`✅ Model loaded: ${MODEL.version}  accuracy: ${(MODEL.accuracy * 100).toFixed(1)}%`);
}

// ============================================================
// Feature Extraction — 37 features matching RF training order
// Core fields (always present): ca_avg, midterm_avg, attendance_avg,
//   past_cgpa, failed_subjects, semester
// Extended fields: from Student record — default to neutral values if absent
// ============================================================

const RISK_TEXT = { low: 'Low Risk', medium: 'Medium Risk', high: 'High Risk' };

function extractFeatures(s) {
  const fi = MODEL.familyIncomeMap;
  const pe = MODEL.parentEduMap;

  const ca       = s.ca_avg         ?? s.ca_avg_pct        ?? 0;
  const midterm  = s.midterm_avg     ?? s.midterm_avg_pct   ?? 0;
  const att      = s.attendance_avg  ?? s.attendance_pct    ?? s.attendance_avg_pct ?? 0;
  const cgpa     = s.past_cgpa       ?? s.cgpa              ?? 0;
  const sem      = s.semester        ?? 1;

  // Encode gender string → 0/1 (female=0, male=1)
  const genderInt = typeof s.gender === 'number' ? s.gender
    : (String(s.gender || '').toLowerCase() === 'male' ? 1 : 0);

  // Encode booleans → 0/1
  const boolInt = v => v === true ? 1 : v === false ? 0 : (v ?? 0);

  return [
    /* 0  semester              */ sem,
    /* 1  year_of_study         */ s.year_of_study          ?? Math.ceil(sem / 2),
    /* 2  age                   */ s.age                    ?? 20,
    /* 3  gender                */ genderInt,
    /* 4  cgpa                  */ cgpa,
    /* 5  sem1_grade            */ s.sem1_grade              ?? cgpa,
    /* 6  sem2_grade            */ s.sem2_grade              ?? cgpa,
    /* 7  admission_grade       */ s.admission_grade         ?? cgpa,
    /* 8  internal_marks_avg    */ s.internal_marks_avg      ?? ca,
    /* 9  external_marks_avg    */ s.external_marks_avg      ?? midterm,
    /* 10 failed_subjects       */ s.failed_subjects         ?? 0,
    /* 11 attendance_pct        */ att,
    /* 12 ca_avg_pct            */ ca,
    /* 13 midterm_avg_pct       */ midterm,
    /* 14 attendance_avg_pct    */ att,
    /* 15 absences_count        */ s.absences_count          ?? 0,
    /* 16 family_income_level   */ fi[s.family_income_level] ?? 1,
    /* 17 scholarship_holder    */ boolInt(s.scholarship_holder),
    /* 18 fees_paid_on_time     */ (s.fees_paid_on_time === undefined ? 1 : boolInt(s.fees_paid_on_time)),
    /* 19 is_debtor             */ boolInt(s.is_debtor),
    /* 20 internet_access       */ (s.internet_access === undefined ? 1 : boolInt(s.internet_access)),
    /* 21 hometown_type         */ s.hometown_type           ?? 0,
    /* 22 travel_time           */ s.travel_time             ?? 30,
    /* 23 study_hours_per_week  */ s.study_hours_per_week    ?? 10,
    /* 24 assignment_completion */ s.assignment_completion   ?? ca,
    /* 25 sleep_hours           */ s.sleep_hours             ?? 7,
    /* 26 motivation_level      */ s.motivation_level        ?? 5,
    /* 27 social_media_hours    */ s.social_media_hours      ?? 3,
    /* 28 going_out_frequency   */ s.going_out_frequency     ?? 3,
    /* 29 exercise_frequency    */ s.exercise_frequency      ?? 3,
    /* 30 extracurricular       */ boolInt(s.extracurricular),
    /* 31 part_time_job         */ boolInt(s.part_time_job),
    /* 32 stress_level          */ s.stress_level            ?? 5,
    /* 33 anxiety_score         */ s.anxiety_score           ?? 5,
    /* 34 depression_score      */ s.depression_score        ?? 5,
    /* 35 health_rating         */ s.health_rating           ?? 5,
    /* 36 parent_education_level*/ pe[s.parent_education_level] ?? 2,
  ];
}

// ============================================================
// Softmax + LR inference
// ============================================================

function softmax(z) {
  const max = Math.max(...z);
  const exp = z.map(v => Math.exp(v - max));
  const sum = exp.reduce((a, b) => a + b, 0);
  return exp.map(v => v / sum);
}

function predict(s) {
  const x       = extractFeatures(s);
  const { means, stds, coef, intercept, classes, classNames } = MODEL;

  // StandardScale
  const xScaled = x.map((v, i) => (v - means[i]) / stds[i]);

  // z = W · x + b
  const z = coef.map((row, c) =>
    row.reduce((sum, w, j) => sum + w * xScaled[j], 0) + intercept[c]
  );

  const probs  = softmax(z);
  const maxIdx = probs.indexOf(Math.max(...probs));

  const classLabel = classes[maxIdx];
  const className  = classNames[maxIdx];
  const confidence = parseFloat(probs[maxIdx].toFixed(4));

  // Continuous risk score 0-100
  // low→8  medium→50  high→92 (probability-weighted midpoints across [0,100])
  const lowIdx  = classes.indexOf(0);
  const medIdx  = classes.indexOf(1);
  const highIdx = classes.indexOf(2);
  const riskScore = Math.round(
    (probs[lowIdx]  ?? 0) * 8  +
    (probs[medIdx]  ?? 0) * 50 +
    (probs[highIdx] ?? 0) * 92
  );

  return {
    risk:         className,
    risk_text:    RISK_TEXT[className],
    score:        riskScore,
    confidence,
    probabilities: {
      low:    parseFloat((probs[lowIdx]  ?? 0).toFixed(4)),
      medium: parseFloat((probs[medIdx]  ?? 0).toFixed(4)),
      high:   parseFloat((probs[highIdx] ?? 0).toFixed(4)),
    },
  };
}

// ============================================================
// Routes
// ============================================================

app.get('/api/health', (req, res) => {
  res.json({
    status:         'ok',
    model:          'RF-LR v2 (Random Forest trained → Logistic Regression inference)',
    version:        MODEL?.version     ?? 'not loaded',
    accuracy:       MODEL?.accuracy    ?? null,
    n_features:     MODEL?.featureNames?.length ?? 0,
    weights_loaded: !!MODEL,
  });
});

// Single prediction
app.post('/api/predict', (req, res) => {
  try {
    if (!MODEL) return res.status(503).json({ message: 'Model not loaded' });
    res.json({ student_id: req.body.student_id, ...predict(req.body) });
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});

// Batch prediction — counselor route calls this
app.post('/api/predict/batch', (req, res) => {
  try {
    if (!MODEL) return res.status(503).json({ message: 'Model not loaded' });

    const { students } = req.body;
    if (!Array.isArray(students) || students.length === 0)
      return res.status(400).json({ message: 'students array is required' });

    const results = students.map(s => ({ student_id: s.student_id, ...predict(s) }));
    res.json({ results, total: results.length, model_version: MODEL.version });
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});

// Hot-reload model from DB without restarting
app.post('/api/reload-model', async (req, res) => {
  try {
    await loadActiveModel();
    res.json({ message: 'Model reloaded', version: MODEL.version });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// ============================================================
// Boot
// ============================================================

mongoose.connect(process.env.MONGODB_URI)
  .then(async () => {
    console.log('✅ MongoDB connected');
    await loadActiveModel();
    app.listen(5001, () => console.log('🤖 ML API running on port 5001'));
  })
  .catch(err => {
    console.error('❌ MongoDB connection failed:', err.message);
    process.exit(1);
  });