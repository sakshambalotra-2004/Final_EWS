const express      = require('express');
const router       = express.Router();
const { protect, authorize } = require('../middleware/auth');
const Student      = require('../models/Student');
const Marks        = require('../models/Marks');
const { Prediction } = require('../models/Prediction');
const Intervention = require('../models/Intervention');
const ChatSession  = require('../models/ChatSession');

router.use(protect, authorize('student'));

// GET /api/student/me
router.get('/me', async (req, res) => {
  try {
    const student = await Student.findOne({ student_id: req.user.student_id });
    if (!student) return res.status(404).json({ message: 'Student record not found' });

    const prediction = await Prediction.findOne({ student_id: student.student_id }).sort({ created_at: -1 });
    const recommendations = generateRecommendations(prediction, student);

    res.json({ student, prediction, recommendations });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// GET /api/student/marks
router.get('/marks', async (req, res) => {
  try {
    const marks = await Marks.find({ student_id: req.user.student_id });
    res.json(marks);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// GET /api/student/interventions
router.get('/interventions', async (req, res) => {
  try {
    const interventions = await Intervention.find({ student_id: req.user.student_id })
      .populate('counselor_id', 'name email')
      .sort({ created_at: -1 });
    res.json(interventions);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// GET /api/student/chat-sessions — get pending/active chat sessions for this student
router.get('/chat-sessions', async (req, res) => {
  try {
    const sessions = await ChatSession.find({
      student_id: req.user.student_id,
      status: { $in: ['waiting', 'active'] }
    })
      .populate('counselor_id', 'name email')
      .sort({ started_at: -1 });
    res.json(sessions);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// PUT /api/student/survey — student submits survey / updates their own lifestyle fields
router.put('/survey', async (req, res) => {
  try {
    const allowed = [
      'study_hours_per_week', 'sleep_hours', 'motivation_level', 'social_media_hours',
      'going_out_frequency', 'exercise_frequency', 'extracurricular', 'part_time_job',
      'stress_level', 'anxiety_score', 'depression_score', 'health_rating',
      'feedback_text', 'survey_text',
      'travel_time', 'internet_access', 'assignment_completion',
    ];
    const update = {};
    allowed.forEach(k => { if (req.body[k] !== undefined) update[k] = req.body[k]; });

    const student = await Student.findOneAndUpdate(
      { student_id: req.user.student_id },
      update,
      { new: true }
    );
    if (!student) return res.status(404).json({ message: 'Student record not found' });
    res.json({ message: 'Survey saved', student });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// ── Recommendation engine ─────────────────────────────────────────────────────
// Uses both prediction.features_used (marks-based) AND student record (lifestyle/mental health)
function generateRecommendations(prediction, student) {
  const recs = [];

  // ── Fallback if no prediction yet ────────────────────────────────────────
  if (!prediction) {
    recs.push('Keep attending classes regularly.');
    recs.push('Submit all assignments on time.');
    if (student?.motivation_level != null && student.motivation_level < 5)
      recs.push('Your motivation seems low — consider talking to your counselor for support.');
    else
      recs.push('Visit your academic advisor if you need guidance.');
    return recs;
  }

  const f = prediction.features_used || {};
  const s = student || {};

  // ── Attendance ────────────────────────────────────────────────────────────
  if (f.attendance_avg != null) {
    if (f.attendance_avg < 60)
      recs.push(`Critical: your attendance is ${f.attendance_avg}% — you may be barred from exams. Contact your counselor immediately.`);
    else if (f.attendance_avg < 75)
      recs.push(`Your attendance is ${f.attendance_avg}% — aim for at least 80% to avoid academic penalties.`);
    else
      recs.push('Great attendance! Keep it consistent through the semester.');
  }

  // ── CA scores ─────────────────────────────────────────────────────────────
  if (f.ca_avg != null) {
    if (f.ca_avg < 40)
      recs.push('Your CA scores are critically low. Seek immediate help from your faculty or the tutoring center.');
    else if (f.ca_avg < 55)
      recs.push('Your continuous assessment scores need improvement. Seek help from your faculty or tutoring center.');
    else
      recs.push('Your CA scores are decent. Push for excellence in the final exams.');
  }

  // ── Midterm ───────────────────────────────────────────────────────────────
  if (f.midterm_avg != null) {
    if (f.midterm_avg < 40)
      recs.push('Your midterm score is very low. Request extra sessions with your professor and form a study group.');
    else if (f.midterm_avg < 55)
      recs.push('Consider joining a study group or requesting extra sessions to improve your midterm performance.');
    else
      recs.push('Solid midterm performance! Maintain this momentum.');
  }

  // ── CGPA ──────────────────────────────────────────────────────────────────
  if (f.past_cgpa != null && f.past_cgpa < 2.5)
    recs.push('Your previous CGPA is a concern. Meet with your academic counselor to create an improvement plan.');

  // ── Failed subjects ───────────────────────────────────────────────────────
  if (f.failed_subjects != null && f.failed_subjects > 0)
    recs.push(`You have ${f.failed_subjects} subject(s) at risk of failure. Prioritize these immediately.`);

  // ── Assignment completion (new field) ─────────────────────────────────────
  if (s.assignment_completion != null) {
    if (s.assignment_completion < 50)
      recs.push(`You have completed only ${s.assignment_completion}% of assignments — try to clear pending work this week.`);
    else if (s.assignment_completion < 75)
      recs.push('Try to improve your assignment completion rate to strengthen your continuous assessment score.');
  }

  // ── Mental health / lifestyle (new fields) ────────────────────────────────
  if (s.stress_level != null && s.stress_level >= 7)
    recs.push('Your stress level is high. Consider speaking to your counselor or using campus wellness resources.');

  if (s.anxiety_score != null && s.anxiety_score >= 7)
    recs.push('High anxiety can affect performance. Breathing exercises, adequate sleep, and counseling can help.');

  if (s.motivation_level != null && s.motivation_level <= 4)
    recs.push('Low motivation detected. Setting small daily goals and talking to a mentor can help rebuild momentum.');

  if (s.sleep_hours != null && s.sleep_hours < 5)
    recs.push('You are sleeping less than 5 hours — this significantly impacts focus and memory. Prioritize rest.');

  if (s.study_hours_per_week != null && s.study_hours_per_week < 5)
    recs.push('Less than 5 study hours per week is too low. Try to dedicate at least 2 focused hours per day.');

  // Return top 4 most relevant recommendations
  return recs.slice(0, 4);
}

module.exports = router;