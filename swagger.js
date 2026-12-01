// build Swagger from docs/*.js files; no route scanning or repair loops
const fs = require('node:fs');
const path = require('node:path');
const document = require('./docs');

function generate() {
  const outputFile = path.join(__dirname, 'swagger-generated.json');
  fs.writeFileSync(outputFile, JSON.stringify(document, null, 2) + '\n');
  console.log('Updated swagger-generated.json from docs/');
}

if (require.main === module) generate();
module.exports = { generate };
