// Loads a db.json file into Supabase: npm run db:import -- path/to/db.json
// It replaces the zones, participants, questions and settings stored in Supabase with the file's contents.
import fs from 'fs';
import { importRaw, usingSupabase } from '../server/db';

const file = process.argv[2] ?? 'data/db.json';
if (!usingSupabase) {
  console.error('Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY first (in a .env file or the environment).');
  process.exit(1);
}
if (!fs.existsSync(file)) {
  console.error(`File not found: ${file}`);
  process.exit(1);
}
const result = await importRaw(JSON.parse(fs.readFileSync(file, 'utf8')));
console.log(`Imported ${result.questions} questions, ${result.zones} zones, ${result.participants} participants and ${result.sessions} saved sessions into Supabase.`);
process.exit(0);
