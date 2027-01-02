'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const {execFileSync} = require('node:child_process'), {gzipSync} = require('node:zlib');
const {extractArchive,displayVersion,earlierBuild} = require('./history');
assert.equal(displayVersion('2.3',5),'2.3');
assert.equal(displayVersion('2.3',6),'2.3.6');
assert.equal(displayVersion('2.9',10),'2.9.10');
assert.equal(displayVersion('3.0',8),'3.0.8');
const target={version:'3.0',build:8};
assert(earlierBuild('2.9',10,target));
assert(earlierBuild('2.10',1,target));
assert(earlierBuild('3.0',7,target));
assert(!earlierBuild('3.0',8,target));
assert(!earlierBuild('3.1',1,target));
assert(!earlierBuild('2.10',1,{version:'2.9',build:10}));
const ref = 'de64d0a4d476598fae79f37c2fe44127cd5da6ff';
const file = 'tools/version.js';
const raw = execFileSync('git', ['archive', '--format=tar', ref, file]);
// Padding is legal after end-of-archive. A tar reader need not consume it;
// make it larger than a pipe so the failure is not a scheduler lottery.
const archive = gzipSync(Buffer.concat([raw, Buffer.alloc(2 * 1024 * 1024)]));
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'kadr-history-'));
try {
  extractArchive(archive, root);
  assert.deepEqual(fs.readFileSync(path.join(root, file)), execFileSync('git', ['show', ref + ':' + file]));
  const bad = Buffer.from(archive);
  bad[bad.length - 8] ^= 1; // Deliberately damage the gzip data CRC.
  for (const bytes of [bad, archive.subarray(0, -5)]) {
    const empty = fs.mkdtempSync(path.join(root, 'bad-'));
    assert.throws(() => extractArchive(bytes, empty));
    assert(!fs.existsSync(path.join(empty, file)), 'corrupt input extracted');
  }
  assert.throws(() => extractArchive(gzipSync(Buffer.from('not a tar archive')), root));
  console.log('PASS padded historical archive; rejected wrong CRC, truncation and invalid tar');
} finally { fs.rmSync(root, {recursive:true, force:true}); }
