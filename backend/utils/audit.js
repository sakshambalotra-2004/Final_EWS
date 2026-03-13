const AuditLog = require('../models/AuditLog');

/**
 * Create an audit log entry.
 * Never throws — audit logging should never crash the main request.
 *
 * @param {Object} req        - Express request object (for ip, user_agent, user)
 * @param {String} category   - 'AUTH' | 'MARKS' | 'PREDICTION' | 'INTERVENTION'
 * @param {String} action     - e.g. 'LOGIN', 'MARKS_UPLOAD', 'PREDICTION_RUN'
 * @param {Object} details    - any extra data to store
 * @param {String} status     - 'SUCCESS' | 'FAILURE'
 * @param {String} message    - optional message (used for failures)
 * @param {Object} userOverride - use when req.user is not yet set (e.g. failed login)
 */
async function audit(req, category, action, details = {}, status = 'SUCCESS', message = null, userOverride = null) {
  try {
    const user = userOverride || req?.user || null;
    await AuditLog.create({
      user_id:    user?._id   || null,
      user_name:  user?.name  || userOverride?.email || 'Unknown',
      user_role:  user?.role  || null,
      user_dept:  user?.dept  || null,
      action,
      category,
      details,
      ip:         req?.ip || req?.headers?.['x-forwarded-for'] || null,
      user_agent: req?.headers?.['user-agent'] || null,
      status,
      message
    });
  } catch (err) {
    // Never let audit logging crash the app
    console.error('Audit log error (non-fatal):', err.message);
  }
}

module.exports = audit;