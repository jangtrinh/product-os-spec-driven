'use strict';
// Reviewed shape of every shipped schema (x-spec-* annotations removed, one schema per line).
// A schema change updates the shapes and this digest together; independent verification remains a controller gate.
const fs = require('node:fs'), path = require('node:path');
const {createHash} = require('node:crypto');
const parse = require('./reference-registry-json.cjs');
const bytes = fs.readFileSync(require.resolve('./reference-registry-new-schema-shapes.json'));
const expected = 'c509fc765785b29ddd44e1eaf4a9624bbe24f0b3176de7a6d252093e9e5782ff';
if (createHash('sha256').update(bytes).digest('hex') !== expected)
  throw Error('unreviewed new-schema baseline bytes');
const shapes = parse(bytes.toString());
const shipped = fs.readdirSync(path.join(__dirname, 'schema')).filter(file => file.endsWith('.schema.json')).sort();
if (Object.keys(shapes).sort().join() !== shipped.join())
  throw Error('schema baseline scope differs from format/schema: '
    + shipped.concat(Object.keys(shapes)).filter(file => !shipped.includes(file) || !Object.hasOwn(shapes, file)).join(', '));
module.exports = file => shapes[file];
