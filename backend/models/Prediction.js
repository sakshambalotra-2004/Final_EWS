const mongoose = require('mongoose');

const predictionSchema = new mongoose.Schema({
  student_id: { type: String, required: true },
  run_id: { type: mongoose.Schema.Types.ObjectId, ref: 'PredictionRun', required: true },
  risk_level: { type: String, enum: ['high', 'medium', 'low'], required: true },
  risk_score: { type: Number, min: 0, max: 100, required: true },
  // Counselor override: when a counselor manually adjusts risk or leaves remarks
  counselor_override: {
    risk_level: { type: String, enum: ['high', 'medium', 'low'], default: null },
    remarks: { type: String, default: '' },
    counselor_id: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    updated_at: { type: Date, default: null }
  },
  features_used: {
    // ── Marks-derived ──────────────────────────────────────────────────
    attendance_avg:  Number,
    ca_avg:          Number,
    midterm_avg:     Number,
    past_cgpa:       Number,
    failed_subjects: Number,
    semester:        Number,
    // ── Student record fields (lifestyle / mental health) ─────────────
    assignment_completion: Number,
    stress_level:          Number,
    anxiety_score:         Number,
    depression_score:      Number,
    motivation_level:      Number,
    sleep_hours:           Number,
    study_hours_per_week:  Number,
    health_rating:         Number,
  },
  model_version: { type: String, default: 'v1.0' },
  created_at: { type: Date, default: Date.now }
});

const predictionRunSchema = new mongoose.Schema({
  triggered_by: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  dept: { type: String, default: null },
  semester_label: { type: String, default: 'Spring 2025' },
  students_processed: { type: Number, default: 0 },
  high_count: { type: Number, default: 0 },
  medium_count: { type: Number, default: 0 },
  low_count: { type: Number, default: 0 },
  model_accuracy: { type: Number, default: null },
  created_at: { type: Date, default: Date.now }
});

const Prediction = mongoose.model('Prediction', predictionSchema);
const PredictionRun = mongoose.model('PredictionRun', predictionRunSchema);

module.exports = { Prediction, PredictionRun };