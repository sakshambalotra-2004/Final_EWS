const mongoose = require('mongoose');

const auditLogSchema = new mongoose.Schema({
  // Who did it
  user_id:   { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  user_name: { type: String, default: 'Unknown' },
  user_role: { type: String, default: null },
  user_dept: { type: String, default: null },

  // What they did
  action:   { type: String, required: true },  // e.g. 'LOGIN', 'MARKS_UPLOAD', 'PREDICTION_RUN'
  category: {
    type: String,
    enum: ['AUTH', 'MARKS', 'PREDICTION', 'INTERVENTION'],
    required: true
  },

  // Details
  details: { type: mongoose.Schema.Types.Mixed, default: {} },

  // Request metadata
  ip:         { type: String, default: null },
  user_agent: { type: String, default: null },

  // Status
  status:  { type: String, enum: ['SUCCESS', 'FAILURE'], default: 'SUCCESS' },
  message: { type: String, default: null },

  created_at: { type: Date, default: Date.now }
});

// Index for fast queries by user, category, date
auditLogSchema.index({ user_id: 1, created_at: -1 });
auditLogSchema.index({ category: 1, created_at: -1 });
auditLogSchema.index({ created_at: -1 });

module.exports = mongoose.models.AuditLog || mongoose.model('AuditLog', auditLogSchema);