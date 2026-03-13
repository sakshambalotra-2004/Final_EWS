const mongoose = require('mongoose');

const studentSchema = new mongoose.Schema({

  // ── Core identity (required at registration) ───────────────────────────
  student_id:   { type: String, required: true, unique: true, trim: true },
  name:         { type: String, required: true, trim: true },
  email:        { type: String, required: true, lowercase: true, trim: true },
  parent_email: { type: String, required: false, lowercase: true, trim: true, default: null },
  dept:         { type: String, enum: ['CS', 'EE', 'ME', 'BBA', 'IT', 'CIVIL', 'MECH'], required: true },
  semester:     { type: Number, min: 1, max: 8, required: true },
  semester_label: { type: String, default: 'Spring 2025' },
  past_cgpa:    { type: Number, min: 0.0, max: 10.0, required: true },
  enrolled_subjects: [{ type: String }],

  // ── Demographics (optional — improves model accuracy) ─────────────────
  age:           { type: Number, min: 16, max: 40, default: 20 },
  gender:        { type: Number, enum: [0, 1], default: 0 },   // 0=female, 1=male
  year_of_study: { type: Number, min: 1, max: 4, default: 1 },

  // ── Academic history (optional) ────────────────────────────────────────
  sem1_grade:            { type: Number, min: 0, max: 10,  default: null },
  sem2_grade:            { type: Number, min: 0, max: 10,  default: null },
  admission_grade:       { type: Number, min: 0, max: 10,  default: null },
  assignment_completion: { type: Number, min: 0, max: 100, default: null }, // % of assignments completed

  // ── Socioeconomic (optional) ───────────────────────────────────────────
  family_income_level:    { type: String,  enum: ['low', 'medium', 'high'], default: 'medium' },
  parent_education_level: { type: String,  enum: ['none', 'high_school', 'bachelor', 'master', 'phd'], default: 'bachelor' },
  scholarship_holder:     { type: Number,  enum: [0, 1], default: 0 },
  fees_paid_on_time:      { type: Number,  enum: [0, 1], default: 1 },
  is_debtor:              { type: Number,  enum: [0, 1], default: 0 },
  internet_access:        { type: Number,  enum: [0, 1], default: 1 },
  hometown_type:          { type: Number,  enum: [0, 1], default: 0 }, // 0=urban, 1=rural
  travel_time:            { type: Number,  min: 0, max: 180, default: 30 }, // minutes

  // ── Lifestyle & behaviour (optional — from student survey) ────────────
  study_hours_per_week:  { type: Number, min: 0, max: 80,  default: 10 },
  sleep_hours:           { type: Number, min: 0, max: 12,  default: 7 },
  motivation_level:      { type: Number, min: 0, max: 10,  default: 5 },
  social_media_hours:    { type: Number, min: 0, max: 16,  default: 3 },
  going_out_frequency:   { type: Number, min: 0, max: 7,   default: 3 },
  exercise_frequency:    { type: Number, min: 0, max: 7,   default: 3 },
  extracurricular:       { type: Number, enum: [0, 1],     default: 0 },
  part_time_job:         { type: Number, enum: [0, 1],     default: 0 },

  // ── Mental health (optional — from counselor/survey) ──────────────────
  stress_level:     { type: Number, min: 0, max: 10, default: 5 },
  anxiety_score:    { type: Number, min: 0, max: 10, default: 5 },
  depression_score: { type: Number, min: 0, max: 10, default: 5 },
  health_rating:    { type: Number, min: 0, max: 10, default: 5 },

  // ── Qualitative text fields (optional — from surveys / counselor) ──────
  feedback_text:   { type: String, default: '' },  // student's own feedback
  survey_text:     { type: String, default: '' },  // survey response text
  counselor_notes: { type: String, default: '' },  // counselor's notes on student

  createdAt: { type: Date, default: Date.now }
});

module.exports = mongoose.models.Student || mongoose.model('Student', studentSchema);