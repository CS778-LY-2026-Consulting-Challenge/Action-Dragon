require('dotenv').config();
function localDatabaseUrl() {
  const url = new URL(process.env.DATABASE_URL ?? '');
  if (
    !['development', 'test'].includes(process.env.NODE_ENV) ||
    !['postgres:', 'postgresql:'].includes(url.protocol) ||
    !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) ||
    !['/action_dragon', '/action_dragon_test'].includes(url.pathname) ||
    [...url.searchParams].some(([key, value]) => key !== 'schema' || value !== 'public')
  ) {
    throw new Error('Local development or test database required. Check backend/.env.');
  }
  if (url.password === 'YOUR_PASSWORD')
    throw new Error('Set your local database password in backend/.env.');
  return url;
}
module.exports = { localDatabaseUrl };
