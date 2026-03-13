const express = require('express');
const router  = express.Router();
const jwt     = require('jsonwebtoken');
const User    = require('../models/User');
const { protect } = require('../middleware/auth');
const audit   = require('../utils/audit');

// POST /api/auth/register
router.post('/register', async (req, res) => {
  try {
    const { name, email, password, role, dept, student_id } = req.body;

    const existing = await User.findOne({ email });
    if (existing) {
      await audit(req, 'AUTH', 'REGISTER_FAILED', { email }, 'FAILURE', 'Email already registered');
      return res.status(400).json({ message: 'Email already registered' });
    }

    const user  = new User({ name, email, password, role, dept, student_id });
    await user.save();

    const token = jwt.sign({ id: user._id }, process.env.JWT_SECRET, { expiresIn: '7d' });

    await audit(req, 'AUTH', 'REGISTER', { email, role, dept }, 'SUCCESS', null, user);
    res.status(201).json({ token, user });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// POST /api/auth/login
router.post('/login', async (req, res) => {
  try {
    const { email, password } = req.body;

    const user = await User.findOne({ email });
    if (!user) {
      await audit(req, 'AUTH', 'LOGIN_FAILED', { email }, 'FAILURE', 'User not found');
      return res.status(401).json({ message: 'Invalid credentials' });
    }

    const isMatch = await user.comparePassword(password);
    if (!isMatch) {
      await audit(req, 'AUTH', 'LOGIN_FAILED', { email }, 'FAILURE', 'Wrong password', user);
      return res.status(401).json({ message: 'Invalid credentials' });
    }

    const token = jwt.sign({ id: user._id }, process.env.JWT_SECRET, { expiresIn: '7d' });

    await audit(req, 'AUTH', 'LOGIN', { email }, 'SUCCESS', null, user);
    res.json({ token, user });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// POST /api/auth/logout
router.post('/logout', protect, async (req, res) => {
  await audit(req, 'AUTH', 'LOGOUT', {}, 'SUCCESS');
  res.json({ message: 'Logged out' });
});

// GET /api/auth/me
router.get('/me', protect, async (req, res) => {
  res.json({ user: req.user });
});

module.exports = router;