const express          = require('express');
const router           = express.Router();
const { protect, authorize } = require('../middleware/auth');
const ChatSession      = require('../models/ChatSession');
const SessionRequest         = require('../models/SessionRequest');
const ScheduledSession       = require('../models/SessionRequest'); // alias — same model
const Intervention     = require('../models/Intervention');
const User             = require('../models/User');
const audit            = require('../utils/audit');
const { GoogleGenerativeAI } = require('@google/generative-ai');

// Lazy Gemini client
let _geminiClient = null;
const getGemini = () => {
  if (!process.env.GEMINI_API_KEY) throw new Error('GEMINI_API_KEY is not set in .env');
  if (!_geminiClient) _geminiClient = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
  return _geminiClient;
};

// ============================
// Gemini AI Summary
// ============================
async function generateSummary(transcript) {
  const genAI = getGemini();
  const model = genAI.getGenerativeModel({ model: 'gemini-2.0-flash' });

  const prompt = `You are an academic counseling assistant. Analyze this counseling chat transcript.

TRANSCRIPT:
${transcript}

Respond ONLY with valid JSON, no markdown, no backticks, no extra text:
{
  "problems_identified": ["list of main problems the student mentioned"],
  "academic_issues": ["specific academic problems: failing subjects, attendance, assignments"],
  "emotional_state": "brief description of the student emotional state",
  "recommended_steps": ["actionable steps the counselor should take next"],
  "overall_summary": "2-3 sentence summary of the session"
}`;

  const result  = await model.generateContent(prompt);
  const content = result.response.text().trim();
  const cleaned = content.replace(/```json|```/g, '').trim();
  return JSON.parse(cleaned);
}


// ============================================================
// STUDENT ROUTES
// ============================================================

// POST /api/chat/student-request — student requests a new session
router.post('/student-request', protect, authorize('student'), async (req, res) => {
  try {
    const { requested_at, topic, reason } = req.body;
    if (!requested_at) return res.status(400).json({ message: 'requested_at is required' });
    if (!topic)        return res.status(400).json({ message: 'topic is required' });

    const requestedDate = new Date(requested_at);
    if (requestedDate <= new Date())
      return res.status(400).json({ message: 'Requested time must be in the future' });

    const student   = await User.findById(req.user._id);
    const counselor = await User.findOne({ role: 'counselor', dept: student.dept });
    if (!counselor)
      return res.status(404).json({ message: 'No counselor found for your department' });

    const existing = await ScheduledSession.findOne({ student_user_id: req.user._id, status: 'pending' });
    if (existing)
      return res.status(400).json({ message: 'You already have a pending session request. Wait for the counselor to respond.' });

    const session = await ScheduledSession.create({
      initiated_by:    'student',
      counselor_id:    counselor._id,
      student_id:      req.user.student_id,
      student_user_id: req.user._id,
      dept:            student.dept,
      scheduled_at:    requestedDate,
      requested_at:    requestedDate,
      topic,
      reason: reason || topic,
      status: 'pending'
    });

    res.status(201).json({ message: 'Session request sent to your counselor.', session });
  } catch (err) {
    console.error('STUDENT REQUEST ERROR:', err);
    res.status(500).json({ message: err.message });
  }
});

// POST /api/chat/session/:id/join — student joins a confirmed session
router.post('/session/:id/join', protect, authorize('student'), async (req, res) => {
  try {
    const scheduled = await ScheduledSession.findById(req.params.id);
    if (!scheduled) return res.status(404).json({ message: 'Session not found' });
    if (String(scheduled.student_user_id) !== String(req.user._id))
      return res.status(403).json({ message: 'Not your session' });
    if (scheduled.status !== 'confirmed' && scheduled.status !== 'active')
      return res.status(400).json({ message: 'Session is not confirmed yet' });

    // Allow joining 10 minutes early
    const tenMinBefore = new Date(scheduled.scheduled_at.getTime() - 10 * 60 * 1000);
    if (new Date() < tenMinBefore)
      return res.status(400).json({
        message: `Session opens at ${scheduled.scheduled_at.toLocaleTimeString()}. You can join up to 10 mins early.`
      });

    if (!scheduled.chat_session_id)
      return res.status(400).json({ message: 'Counselor has not opened the chat room yet. Please wait.' });

    const chatSession = await ChatSession.findById(scheduled.chat_session_id);
    if (!chatSession || chatSession.status === 'ended')
      return res.status(400).json({ message: 'Chat session is not available.' });

    res.json({ session_id: chatSession._id, message: 'Joining chat room.' });
  } catch (err) {
    console.error('STUDENT JOIN ERROR:', err);
    res.status(500).json({ message: err.message });
  }
});

// DELETE /api/chat/schedule/:id/cancel — student cancels pending/confirmed session
router.delete('/schedule/:id/cancel', protect, authorize('student'), async (req, res) => {
  try {
    const session = await ScheduledSession.findById(req.params.id);
    if (!session) return res.status(404).json({ message: 'Session not found' });
    if (String(session.student_user_id) !== String(req.user._id))
      return res.status(403).json({ message: 'Not your session' });
    if (!['pending', 'confirmed'].includes(session.status))
      return res.status(400).json({ message: `Cannot cancel a ${session.status} session` });

    session.status = 'cancelled';
    await session.save();
    res.json({ message: 'Session cancelled.' });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// ============================================================
// COUNSELOR ROUTES
// ============================================================

// GET /api/chat/requests — counselor sees all their session requests (all statuses)
router.get('/requests', protect, authorize('counselor'), async (req, res) => {
  try {
    const sessions = await ScheduledSession.find({ counselor_id: req.user._id })
      .populate('student_user_id', 'name email')
      .populate('counselor_id', 'name email')
      .populate('chat_session_id')
      .sort({ created_at: -1 });
    res.json(sessions);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// GET /api/chat/my-requests — student sees their own session requests
router.get('/my-requests', protect, authorize('student'), async (req, res) => {
  try {
    const sessions = await ScheduledSession.find({ student_user_id: req.user._id })
      .populate('counselor_id', 'name email')
      .populate('chat_session_id')
      .sort({ created_at: -1 });
    res.json(sessions);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// POST /api/chat/schedule/create — counselor schedules a session
// Flow A (direct):       { student_id, scheduled_at, topic, notes }
// Flow B (intervention): { intervention_id, scheduled_at, topic, notes }
router.post('/schedule/create', protect, authorize('counselor'), async (req, res) => {
  try {
    const { intervention_id, student_id, scheduled_at, topic, notes } = req.body;
    if (!scheduled_at) return res.status(400).json({ message: 'scheduled_at is required' });

    const scheduledDate = new Date(scheduled_at);
    if (scheduledDate <= new Date())
      return res.status(400).json({ message: 'Scheduled time must be in the future' });

    let resolvedStudentId   = student_id || null;
    let resolvedStudentUser = null;
    let resolvedIntervention = null;
    let resolvedDept         = req.user.dept;

    if (intervention_id) {
      // Flow B — link to existing intervention
      resolvedIntervention = await Intervention.findById(intervention_id);
      if (!resolvedIntervention) return res.status(404).json({ message: 'Intervention not found' });

      resolvedStudentId   = resolvedIntervention.student_id;
      resolvedStudentUser = await User.findOne({ student_id: resolvedStudentId });
      resolvedDept        = resolvedIntervention.dept || req.user.dept;

      const existing = await ScheduledSession.findOne({ intervention_id, status: { $in: ['pending', 'confirmed'] } });
      if (existing)
        return res.status(400).json({ message: 'An active scheduled session already exists for this intervention.' });
    } else {
      // Flow A — direct scheduling by student_id
      if (!resolvedStudentId) return res.status(400).json({ message: 'Either student_id or intervention_id is required' });

      resolvedStudentUser = await User.findOne({ student_id: resolvedStudentId });
      if (!resolvedStudentUser) return res.status(404).json({ message: `No user found for student ID: ${resolvedStudentId}` });
    }

    const session = await ScheduledSession.create({
      initiated_by:    'counselor',
      counselor_id:    req.user._id,
      student_id:      resolvedStudentId,
      student_user_id: resolvedStudentUser?._id || null,
      intervention_id: resolvedIntervention?._id || null,
      dept:            resolvedDept,
      scheduled_at:    scheduledDate,
      topic:           topic || 'Academic Counseling Session',
      notes:           notes || '',
      status:          'confirmed'
    });

    res.status(201).json({ message: 'Session scheduled. Student will see it on their dashboard.', session });
  } catch (err) {
    console.error('SCHEDULE CREATE ERROR:', err);
    res.status(500).json({ message: err.message });
  }
});

// PUT /api/chat/schedule/:id/approve — counselor approves student request
router.put('/schedule/:id/approve', protect, authorize('counselor'), async (req, res) => {
  try {
    const session = await ScheduledSession.findById(req.params.id);
    if (!session) return res.status(404).json({ message: 'Session not found' });
    if (String(session.counselor_id) !== String(req.user._id))
      return res.status(403).json({ message: 'Not your session' });
    if (session.status !== 'pending')
      return res.status(400).json({ message: 'Session is not pending' });

    if (req.body.scheduled_at) {
      const d = new Date(req.body.scheduled_at);
      if (d > new Date()) session.scheduled_at = d;
    }

    session.status = 'confirmed';
    await session.save();
    res.json({ message: 'Session approved.', session });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// PUT /api/chat/schedule/:id/decline — counselor declines student request
router.put('/schedule/:id/decline', protect, authorize('counselor'), async (req, res) => {
  try {
    const session = await ScheduledSession.findById(req.params.id);
    if (!session) return res.status(404).json({ message: 'Session not found' });
    if (String(session.counselor_id) !== String(req.user._id))
      return res.status(403).json({ message: 'Not your session' });
    if (session.status !== 'pending')
      return res.status(400).json({ message: 'Session is not pending' });

    session.status         = 'declined';
    session.decline_reason = req.body.reason || null;
    await session.save();
    res.json({ message: 'Session declined.', session });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// POST /api/chat/schedule/:id/open — counselor opens chat room (max 10 mins early)
router.post('/schedule/:id/open', protect, authorize('counselor'), async (req, res) => {
  try {
    const scheduled = await ScheduledSession.findById(req.params.id);
    if (!scheduled) return res.status(404).json({ message: 'Scheduled session not found' });
    if (String(scheduled.counselor_id) !== String(req.user._id))
      return res.status(403).json({ message: 'Not your session' });
    if (scheduled.status !== 'confirmed')
      return res.status(400).json({ message: 'Session must be confirmed before opening' });

    // Reuse existing open chat session
    if (scheduled.chat_session_id) {
      const existing = await ChatSession.findById(scheduled.chat_session_id);
      if (existing && existing.status !== 'ended')
        return res.json({ session_id: existing._id, message: 'Chat room already open' });
    }

    // Allow joining 10 minutes early
    const tenMinBefore = new Date(scheduled.scheduled_at.getTime() - 10 * 60 * 1000);
    if (new Date() < tenMinBefore)
      return res.status(400).json({
        message: `Chat opens at ${scheduled.scheduled_at.toLocaleTimeString()}. You can join up to 10 mins early.`
      });

    const chatSession = await ChatSession.create({
      intervention_id:    scheduled.intervention_id || null,
      session_request_id: scheduled._id,
      counselor_id:       req.user._id,
      student_id:         scheduled.student_id,
      student_user_id:    scheduled.student_user_id,
      status:             'waiting'
    });

    scheduled.chat_session_id = chatSession._id;
    await scheduled.save();

    await audit(req, 'INTERVENTION', 'CHAT_SESSION_STARTED', {
      session_id:           chatSession._id,
      scheduled_session_id: scheduled._id,
      student_id:           scheduled.student_id
    });

    res.status(201).json({ session_id: chatSession._id, message: 'Chat room opened. Waiting for student.' });
  } catch (err) {
    console.error('OPEN CHAT ERROR:', err);
    res.status(500).json({ message: err.message });
  }
});

// POST /api/chat/:session_id/end — end session + generate AI summary
router.post('/:session_id/end', protect, authorize('counselor'), async (req, res) => {
  try {
    const session = await ChatSession.findById(req.params.session_id);
    if (!session)              return res.status(404).json({ message: 'Session not found' });
    if (session.status === 'ended') return res.status(400).json({ message: 'Session already ended' });

    session.status   = 'ended';
    session.ended_at = new Date();
    await session.save();

    await ScheduledSession.findOneAndUpdate(
      { chat_session_id: session._id },
      { status: 'completed' }
    );

    if (session.messages.length === 0)
      return res.json({ message: 'Session ended. No messages to summarize.', session_id: session._id });

    const transcript = session.messages
      .map(m => `[${m.sender_role.toUpperCase()}] ${m.sender_name}: ${m.message}`)
      .join('\n');

    let summary = null;
    try {
      summary = await generateSummary(transcript);
      session.summary = { ...summary, generated_at: new Date() };
      await session.save();
      console.log('[AI SUMMARY] Generated successfully for session', session._id);
    } catch (aiErr) {
      console.error('[AI SUMMARY FAILED] session:', session._id);
      console.error('[AI SUMMARY FAILED] error:', aiErr.message);
    }

    await audit(req, 'INTERVENTION', 'CHAT_SESSION_ENDED', {
      session_id:        session._id,
      message_count:     session.messages.length,
      summary_generated: !!summary
    });

    res.json({ message: 'Session ended', session_id: session._id, summary, transcript: session.messages });
  } catch (err) {
    console.error('CHAT END ERROR:', err);
    res.status(500).json({ message: err.message });
  }
});

// GET /api/chat/intervention/:intervention_id
// ⚠️  Must be declared BEFORE /:session_id to avoid the wildcard swallowing it
router.get('/intervention/:intervention_id', protect, async (req, res) => {
  try {
    const sessions = await ChatSession.find({ intervention_id: req.params.intervention_id }).sort({ started_at: -1 });
    res.json(sessions);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// GET /api/chat/:session_id
router.get('/:session_id', protect, async (req, res) => {
  try {
    const session = await ChatSession.findById(req.params.session_id)
      .populate('counselor_id', 'name email')
      .populate('student_user_id', 'name email');
    if (!session) return res.status(404).json({ message: 'Session not found' });
    res.json(session);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

module.exports = router;