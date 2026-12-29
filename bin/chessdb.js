#!/usr/bin/env node
'use strict';
const fs = require('fs');
const ChessDB = require('../chessdb.js');
const [cmd, file] = process.argv.slice(2);
function readInput() { return file ? fs.readFileSync(file) : fs.readFileSync(0); }
if (cmd === 'encode') {
  const data = readInput();
  const { fens, stats, checksum } = ChessDB.encodeBytes(new Uint8Array(data));
  console.error(`ChessDB: ${stats.payloadBytes} bytes -> ${stats.boards} board(s), crc32 ${checksum}`);
  console.log(fens.join('\n'));
} else if (cmd === 'decode') {
  const out = ChessDB.decodeFens(readInput().toString('utf8'));
  console.error(`ChessDB: checksum ${out.checksum} OK, ${out.bytes.length} bytes`);
  process.stdout.write(Buffer.from(out.bytes));
} else if (cmd === 'stats') {
  const n = Number(file || 0);
  console.log(JSON.stringify(ChessDB.statsFor(n), null, 2));
} else {
  console.error('Usage: chessdb encode [file] | decode [file] | stats <bytes>   (stdin if no file)');
  process.exit(cmd ? 1 : 0);
}
