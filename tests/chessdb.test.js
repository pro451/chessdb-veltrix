'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { execFileSync } = require('node:child_process');
const path = require('node:path');
const ChessDB = require('../chessdb.js');

test('roundtrip empty and short text', () => {
  for (const s of ['', 'a', 'hello chess', '{"a":1}'])
    assert.strictEqual(ChessDB.decodeText(ChessDB.encodeText(s).fens), s);
});
test('roundtrip unicode', () => {
  const s = 'héllo ♞ शतरंज 日本語 🎉 ñ'.repeat(20);
  assert.strictEqual(ChessDB.decodeText(ChessDB.encodeText(s).fens.join('\n')), s);
});
test('roundtrip JSON', () => {
  const obj = { user: 'Hanshik', founder: 'Veltrix Solutions', rows: [{ id: 1, ok: true }, { id: 2, ok: false }], n: null };
  assert.deepStrictEqual(ChessDB.decodeJSON(ChessDB.encodeJSON(obj).fens), obj);
});
test('roundtrip large 100KB random bytes', () => {
  const bytes = new Uint8Array(100000);
  for (let i = 0; i < bytes.length; i++) bytes[i] = (i * 2654435761 >>> 13) & 0xFF;
  const { fens, stats } = ChessDB.encodeBytes(bytes);
  assert.strictEqual(stats.boards, Math.ceil((100000 + 13) / 28));
  assert.deepStrictEqual(ChessDB.decodeFens(fens).bytes, bytes);
});
test('every board is syntactically valid FEN placement', () => {
  const { fens } = ChessDB.encodeText('x'.repeat(500));
  for (const fen of fens) assert.strictEqual(ChessDB.boardFromFen(fen).length, 64);
});
test('checksum catches a moved piece', () => {
  const { fens } = ChessDB.encodeText('do not tamper with this payload at all please');
  const squares = ChessDB.boardFromFen(fens[1]);
  squares[10] = squares[10] === 'Q' ? 'K' : 'Q';
  fens[1] = ChessDB.fenFromSquares(squares, 2);
  assert.throws(() => ChessDB.decodeFens(fens), /checksum mismatch/);
});
test('rejects garbage and truncated boards', () => {
  assert.throws(() => ChessDB.decodeFens('8/8/8/8/8/8/8/8 w - - 0 1'), /bad magic|chunk/);
  assert.throws(() => ChessDB.decodeFens('not a fen'), /invalid FEN/);
  const { fens } = ChessDB.encodeText('y'.repeat(200));
  assert.throws(() => ChessDB.decodeFens(fens.slice(0, 2)), /truncated/);
});
test('capacity stats', () => {
  const s = ChessDB.statsFor(280);
  assert.strictEqual(s.bytesPerBoard, 28);
  assert.strictEqual(s.boards, 11);
  assert.ok(s.efficiency > 0.9);
});
test('CLI encode/decode roundtrip via stdin', () => {
  const cli = path.join(__dirname, '..', 'bin', 'chessdb.js');
  const fens = execFileSync(process.execPath, [cli, 'encode'], { input: 'cli says hi ♟' }).toString();
  const back = execFileSync(process.execPath, [cli, 'decode'], { input: fens }).toString();
  assert.strictEqual(back, 'cli says hi ♟');
});
