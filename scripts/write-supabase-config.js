const fs = require('fs');
const path = require('path');

const url = process.env.SUPABASE_URL || 'https://usdmkztlkcegqadfbyri.supabase.co';
const publishableKey =
  process.env.SUPABASE_PUBLISHABLE_KEY || 'sb_publishable_4EZGQCfLOeLzmQ3iGdyyWg_u3NUj2Dm';
const googleAuthEnabled = process.env.SUPABASE_GOOGLE_AUTH_ENABLED !== 'false';

if (publishableKey.startsWith('sb_secret_') || publishableKey.includes('service_role')) {
  throw new Error('Refusing to write a secret/service_role key into public supabase-config.js');
}

const out = [
  '// Generated for Ahuja Atelier Art public frontend (publishable key only).',
  'window.SUPABASE_CONFIG = ' +
    JSON.stringify({ url, publishableKey, googleAuthEnabled }, null, 2) +
    ';',
  '',
].join('\n');

fs.writeFileSync(path.join(__dirname, '..', 'supabase-config.js'), out, 'utf8');
console.log('Wrote supabase-config.js for', url);
