// Runs before every wrangler build. If this copy has no config.json (it is per-shop and not
// stored in the repo), create the starter from tools/config.template.json. Never overwrites an existing one.
const fs = require('fs');
if (!fs.existsSync('config.json')) {
  fs.copyFileSync('tools/config.template.json', 'config.json');
  console.log('config.json was missing; created it from tools/config.template.json');
}
