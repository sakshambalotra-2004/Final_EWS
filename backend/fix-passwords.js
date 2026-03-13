// fix-passwords.js
// Run once to fix all existing student accounts with double-hashed passwords
// Usage: node fix-passwords.js

require('dotenv').config();
const mongoose = require('mongoose');
const User     = require('./models/User');

mongoose.connect(process.env.MONGODB_URI)
  .then(async () => {
    console.log('Connected to MongoDB');

    const students = await User.find({ role: 'student' });
    console.log(`Found ${students.length} student accounts to fix...`);

    let fixed = 0;
    for (const s of students) {
      s.password = 'Student@123'; // plain text — pre('save') hook hashes it once
      await s.save();
      console.log(`✓ Reset: ${s.email}`);
      fixed++;
    }

    console.log(`\n✅ Done — reset ${fixed} student passwords to: Student@123`);
    process.exit(0);
  })
  .catch(err => {
    console.error('❌ Error:', err.message);
    process.exit(1);
  });