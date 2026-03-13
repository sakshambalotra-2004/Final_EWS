const mongoose = require('mongoose');

/**
 * SessionRequest — scheduling model
 *
 * Flow A (counselor-initiated):
 *   counselor creates request → student sees it on dashboard → student joins at scheduled time
 *
 * Flow B (student-initiated):
 *   student requests session with date/time + reason → counselor sees it in pending list →
 *   counselor approves (sets scheduled_at) or declines (sets declined_reason)
 *
 * Once approved/confirmed, both sides see a reminder banner 10 min before scheduled_at.
 * At or after scheduled_at, the "Join Session" button becomes active.
 * When BOTH join, a ChatSession is created and linked via chat_session_id.
 */
const sessionRequestSchema = new mongoose.Schema({

  // Who is involved
  counselor_id:    { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  student_id:      { type: String, required: true },          // e.g. "CS001"
  student_user_id: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },

  // Optional link to a counselor-created intervention
  intervention_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Intervention', default: null },

  // Who initiated: 'counselor' | 'student'
  initiated_by: { type: String, enum: ['counselor', 'student'], required: true },

  // Scheduling — unified field name used throughout routes
  scheduled_at:  { type: Date, required: true },    // final agreed date/time
  requested_at:  { type: Date, default: null },      // student's preferred date (Flow B)

  // Topic / reason
  topic:  { type: String, default: '' },
  reason: { type: String, default: '' },   // FIX: added 'reason' field used in student request route
  notes:  { type: String, default: '' },

  // Approval flow
  // FIX: added 'confirmed' to enum — routes use 'confirmed', not 'approved'
  status: {
    type:    String,
    enum:    ['pending', 'approved', 'confirmed', 'declined', 'active', 'completed', 'cancelled'],
    default: 'pending'
  },
  decline_reason: { type: String, default: null },   // FIX: renamed from declined_reason to match route usage

  // Linked chat session (set when counselor opens the room)
  chat_session_id: { type: mongoose.Schema.Types.ObjectId, ref: 'ChatSession', default: null },

  // Department scoping
  dept: { type: String, default: null },

  // Reminder tracking
  reminder_sent: { type: Boolean, default: false },

  created_at: { type: Date, default: Date.now },
  updated_at: { type: Date, default: Date.now }
});

sessionRequestSchema.pre('save', function (next) {
  this.updated_at = new Date();
  next();
});

module.exports = mongoose.model('SessionRequest', sessionRequestSchema);