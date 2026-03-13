const express = require('express');
const router  = express.Router();
const multer  = require('multer');
const csv     = require('csv-parser');
const fs      = require('fs');
const { protect, authorize } = require('../middleware/auth');
const Student = require('../models/Student');
const User    = require('../models/User');
const Subject = require('../models/Subject');

const upload = multer({ dest: '/tmp/' });

router.use(protect, authorize('admin'));

// ── Helper: safely parse a number, return null if blank/NaN ───────────────
const num  = (v, fallback = null) => { const n = parseFloat(v); return isNaN(n) ? fallback : n; };
const int0 = (v, fallback = 0)    => { const n = parseInt(v);   return isNaN(n) ? fallback : n; };

// POST /api/admin/uploadrecords — upload student master CSV
// Supports both the original 8-column CSV and the full 34-column CSV
router.post('/uploadrecords', upload.single('file'), async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ message: 'No file uploaded' });

    const results = [];
    fs.createReadStream(req.file.path)
      .pipe(csv())
      .on('data', (data) => results.push(data))
      .on('end', async () => {
        let created = 0, updated = 0;

        for (const row of results) {
          const sid = row.student_id?.trim();
          if (!sid) continue;

          const studentData = {
            student_id:   sid,
            name:         row.name?.trim(),
            email:        row.email?.trim().toLowerCase(),
            parent_email: row.parent_email?.trim().toLowerCase(),
            dept:         row.dept?.trim(),
            semester:     int0(row.semester, 1),
            past_cgpa:    num(row.past_cgpa) ?? num(row.cgpa) ?? 0,
            enrolled_subjects: row.enrolled_subjects
              ? row.enrolled_subjects.split(/[;|]/).map(s => s.trim()).filter(Boolean)
              : [],

            // ── Optional extended fields (silently ignored if not in CSV) ──
            age:           num(row.age)           ?? undefined,
            gender:        num(row.gender)        ?? undefined,
            year_of_study: num(row.year_of_study) ?? undefined,

            sem1_grade:      num(row.sem1_grade)      ?? undefined,
            sem2_grade:      num(row.sem2_grade)      ?? undefined,
            admission_grade: num(row.admission_grade) ?? undefined,

            family_income_level:    row.family_income_level?.trim()    || undefined,
            parent_education_level: row.parent_education_level?.trim() || undefined,
            scholarship_holder:     num(row.scholarship_holder)        ?? undefined,
            fees_paid_on_time:      num(row.fees_paid_on_time)         ?? undefined,
            is_debtor:              num(row.is_debtor)                  ?? undefined,
            internet_access:        num(row.internet_access)           ?? undefined,
            hometown_type:          num(row.hometown_type)             ?? undefined,
            travel_time:            num(row.travel_time)               ?? undefined,

            study_hours_per_week: num(row.study_hours_per_week) ?? undefined,
            sleep_hours:          num(row.sleep_hours)          ?? undefined,
            motivation_level:     num(row.motivation_level)     ?? undefined,
            social_media_hours:   num(row.social_media_hours)   ?? undefined,
            going_out_frequency:  num(row.going_out_frequency)  ?? undefined,
            exercise_frequency:   num(row.exercise_frequency)   ?? undefined,
            extracurricular:      num(row.extracurricular)      ?? undefined,
            part_time_job:        num(row.part_time_job)        ?? undefined,

            stress_level:     num(row.stress_level)     ?? undefined,
            anxiety_score:    num(row.anxiety_score)    ?? undefined,
            depression_score: num(row.depression_score) ?? undefined,
            health_rating:    num(row.health_rating)    ?? undefined,

            // ── New fields from RF predictions CSV ──────────────────────
            semester_label:        row.semester_label?.trim()        || undefined,
            assignment_completion: num(row.assignment_completion)    ?? undefined,
            feedback_text:         row.feedback_text?.trim()         || undefined,
            survey_text:           row.survey_text?.trim()           || undefined,
            counselor_notes:       row.counselor_notes?.trim()       || undefined,
          };

          // Remove undefined keys so existing DB values aren't overwritten with undefined
          Object.keys(studentData).forEach(k => studentData[k] === undefined && delete studentData[k]);

          const existing = await Student.findOne({ student_id: sid });
          if (existing) {
            await Student.updateOne({ student_id: sid }, studentData);
            updated++;
          } else {
            await Student.create(studentData);

            const existingUser = await User.findOne({ email: studentData.email });
            if (!existingUser) {
              const newUser = new User({
                name:       studentData.name,
                email:      studentData.email,
                password:   'Student@123',
                role:       'student',
                dept:       studentData.dept,
                student_id: sid,
              });
              await newUser.save();
            }
            created++;
          }
        }

        fs.unlinkSync(req.file.path);
        res.json({ message: `Processed ${results.length} records`, created, updated });
      });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// GET /api/admin/students
router.get('/students', async (req, res) => {
  try {
    const students = await Student.find().sort({ student_id: 1 });
    res.json(students);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// GET /api/admin/users
router.get('/users', async (req, res) => {
  try {
    const users = await User.find().sort({ createdAt: -1 });
    res.json(users);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// POST /api/admin/users
router.post('/users', async (req, res) => {
  try {
    const { name, email, password, role, dept, student_id } = req.body;
    const existing = await User.findOne({ email });
    if (existing) return res.status(400).json({ message: 'Email already exists' });
    const user = new User({ name, email, password, role, dept, student_id });
    await user.save();
    res.status(201).json(user);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// POST /api/admin/reset-student-passwords
router.post('/reset-student-passwords', async (req, res) => {
  try {
    const students = await User.find({ role: 'student' });
    let fixed = 0;
    for (const s of students) { s.password = 'Student@123'; await s.save(); fixed++; }
    res.json({ message: `Reset passwords for ${fixed} student accounts. Default: Student@123` });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// POST /api/admin/subjects
router.post('/subjects', async (req, res) => {
  try {
    const { subject_code, subject_name, dept, semester, semester_label } = req.body;
    const existing = await Subject.findOne({ subject_code });
    if (existing) return res.status(400).json({ message: 'Subject code already exists' });
    const subject = await Subject.create({ subject_code, subject_name, dept, semester, semester_label });
    res.status(201).json(subject);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// PUT /api/admin/subjects/:id/assign
router.put('/subjects/:id/assign', async (req, res) => {
  try {
    const { faculty_id } = req.body;
    const subject = await Subject.findByIdAndUpdate(req.params.id, { faculty_id }, { new: true })
      .populate('faculty_id', 'name email');
    if (!subject) return res.status(404).json({ message: 'Subject not found' });
    res.json(subject);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// GET /api/admin/analytics
router.get('/analytics', async (req, res) => {
  try {
    const { Prediction } = require('../models/Prediction');
    const totalStudents = await Student.countDocuments();
    const predictions   = await Prediction.find().sort({ created_at: -1 }).limit(100);

    const high   = predictions.filter(p => p.risk_level === 'high').length;
    const medium = predictions.filter(p => p.risk_level === 'medium').length;
    const low    = predictions.filter(p => p.risk_level === 'low').length;

    const deptBreakdown = await Student.aggregate([
      { $group: { _id: '$dept', count: { $sum: 1 } } }
    ]);

    res.json({ totalStudents, riskBreakdown: { high, medium, low }, deptBreakdown, totalPredictions: predictions.length });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// POST /api/admin/upload-model (legacy — kept for compatibility)
router.post('/upload-model', upload.single('file'), async (req, res) => {
  res.status(410).json({
    message: 'This endpoint is no longer used. The model is now stored via seed-model.js in the ml-model folder.',
    hint:    'Run: cd ml-model && node seed-model.js'
  });
});

module.exports = router;