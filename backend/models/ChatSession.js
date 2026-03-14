const mongoose = require('mongoose');

const messageSchema = new mongoose.Schema({
  sender_id:   { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  sender_name: { type: String, required: true },
  sender_role: { type: String, enum: ['counselor', 'student'], required: true },
  message:     { type: String, required: true },
  timestamp:   { type: Date, default: Date.now }
});

const chatSessionSchema = new mongoose.Schema({
  intervention_id:    { type: mongoose.Schema.Types.ObjectId, ref: 'Intervention', default: null },
  session_request_id: { type: mongoose.Schema.Types.ObjectId, ref: 'SessionRequest', default: null },
  counselor_id:       { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  student_id:         { type: String, required: true },
  student_user_id:    { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },

  status: {
    type:    String,
    enum:    ['waiting', 'active', 'ended'],
    default: 'waiting'
  },

  counselor_joined: { type: Boolean, default: false },
  student_joined:   { type: Boolean, default: false },

  messages: [messageSchema],

  summary: {
    problems_identified: { type: [String], default: [] },
    academic_issues:     { type: [String], default: [] },
    emotional_state:     { type: String,   default: null },
    recommended_steps:   { type: [String], default: [] },
    overall_summary:     { type: String,   default: null },
    transcript:          { type: String,   default: null },
    generated_by:        { type: String,   default: null },
    generated_at:        { type: Date,     default: null }
    ,
    // Manual summary entered by a counselor (overrides AI summary when present)
    manual: {
      text:         { type: String, default: null },
      counselor_id: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
      counselor_name: { type: String, default: null },
      created_at:   { type: Date, default: null }
    }
  },

  started_at: { type: Date, default: Date.now },
  ended_at:   { type: Date, default: null }
});

module.exports = mongoose.model('ChatSession', chatSessionSchema);