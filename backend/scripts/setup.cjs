const fs = require('node:fs');
const crypto = require('node:crypto');
if (!fs.existsSync('.env')) {
  const text = fs
    .readFileSync('.env.example', 'utf8')
    .replace(
      'JWT_SECRET=GENERATE_A_LOCAL_SECRET',
      'JWT_SECRET=' + crypto.randomBytes(48).toString('hex'),
    );
  fs.writeFileSync('.env', text, { flag: 'wx', mode: 0o600 });
}
