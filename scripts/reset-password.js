// Reset (or create) a website login from the server console:
//   npm run reset-password            -> asks for username and new password
//   npm run reset-password -- wezi    -> asks only for the new password
require('dotenv').config();
const readline = require('readline');
const bcrypt = require('bcryptjs');
const mongoose = require('mongoose');
const store = require('../services/store');

const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
const ask = (q, hidden) => new Promise((res) => {
  if (!hidden) return rl.question(q, res);
  process.stdout.write(q);
  const onData = (c) => { c = String(c); if (['\n', '\r', '\u0004'].includes(c)) process.stdin.removeListener('data', onData); else readline.cursorTo(process.stdout, q.length); };
  process.stdin.on('data', onData);
  rl.question('', (a) => { process.stdout.write('\n'); res(a); });
});

(async () => {
  await store.connect(process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/gold_coach');
  const username = (process.argv[2] || await ask('Username: ')).trim().toLowerCase();
  const pw = await ask('New password (min 10 characters): ', true);
  if (pw.length < 10) { console.log('Too short. Nothing changed.'); process.exit(1); }
  const hash = await bcrypt.hash(pw, 12);
  if (await store.findUser(username)) {
    await store.updateUser(username, { passwordHash: hash, $inc: { sessionVersion: 1 } });
    console.log(`Password for "${username}" changed. All devices are logged out.`);
  } else {
    await store.createUser({ username, name: username, passwordHash: hash });
    console.log(`Login "${username}" created.`);
  }
  rl.close(); await mongoose.disconnect().catch(() => {}); process.exit(0);
})();
