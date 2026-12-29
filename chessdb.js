/* ChessDB — store data as chess pieces.
   Each square holds one of 13 states (empty + 12 piece kinds), so a board
   is 64 base-13 digits. First 62 squares carry a 28-byte chunk as a big
   integer (13^62 > 2^224); last 2 squares carry the chunk length.
   Frame: "CDB1" magic + version + uint32 length + uint32 CRC32 + payload.
   Format only: boards are syntactically FEN, not legal chess positions,
   and nothing here talks to Chess.com or any chess site. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.ChessDB = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var SYMBOLS = ['.', 'P', 'N', 'B', 'R', 'Q', 'K', 'p', 'n', 'b', 'r', 'q', 'k'];
  var DIGIT = {}; SYMBOLS.forEach(function (s, i) { DIGIT[s] = i; });
  var CHUNK = 28, DATA_SQUARES = 62, HEADER = 13, MAGIC = 'CDB1', VERSION = 1;

  var CRC_TABLE = null;
  function crc32(bytes) {
    if (!CRC_TABLE) {
      CRC_TABLE = [];
      for (var n = 0; n < 256; n++) {
        var c = n;
        for (var k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
        CRC_TABLE[n] = c >>> 0;
      }
    }
    var crc = 0xFFFFFFFF;
    for (var i = 0; i < bytes.length; i++) crc = CRC_TABLE[(crc ^ bytes[i]) & 0xFF] ^ (crc >>> 8);
    return (crc ^ 0xFFFFFFFF) >>> 0;
  }

  function frame(payload) {
    var out = new Uint8Array(HEADER + payload.length);
    for (var i = 0; i < 4; i++) out[i] = MAGIC.charCodeAt(i);
    out[4] = VERSION;
    var len = payload.length, crc = crc32(payload);
    out[5] = len >>> 24; out[6] = len >>> 16; out[7] = len >>> 8; out[8] = len;
    out[9] = crc >>> 24; out[10] = crc >>> 16; out[11] = crc >>> 8; out[12] = crc;
    out.set(payload, HEADER);
    return out;
  }

  function chunkToSquares(chunk) {
    var n = 0n;
    for (var i = 0; i < chunk.length; i++) n = (n << 8n) | BigInt(chunk[i]);
    var squares = new Array(64);
    for (var s = 0; s < DATA_SQUARES; s++) { squares[s] = SYMBOLS[Number(n % 13n)]; n /= 13n; }
    if (n !== 0n) throw new Error('chunk overflow');
    squares[62] = SYMBOLS[chunk.length % 13];
    squares[63] = SYMBOLS[Math.floor(chunk.length / 13)];
    return squares;
  }

  function squaresToFen(squares, moveNo) {
    var ranks = [];
    for (var r = 0; r < 8; r++) {
      var row = '', empty = 0;
      for (var f = 0; f < 8; f++) {
        var s = squares[r * 8 + f];
        if (s === '.') empty++;
        else { if (empty) { row += empty; empty = 0; } row += s; }
      }
      if (empty) row += empty;
      ranks.push(row || '8');
    }
    return ranks.join('/') + ' w - - 0 ' + (moveNo || 1);
  }

  function fenToSquares(fen) {
    var placement = String(fen).trim().split(/\s+/)[0];
    var ranks = placement.split('/');
    if (ranks.length !== 8) throw new Error('invalid FEN: expected 8 ranks in "' + fen + '"');
    var squares = [];
    ranks.forEach(function (rank) {
      var files = 0;
      for (var i = 0; i < rank.length; i++) {
        var ch = rank[i];
        if (ch >= '1' && ch <= '8') { var e = +ch; files += e; while (e--) squares.push('.'); }
        else if (DIGIT[ch] !== undefined && ch !== '.') { files++; squares.push(ch); }
        else throw new Error('invalid FEN character: ' + ch);
      }
      if (files !== 8) throw new Error('invalid FEN: rank "' + rank + '" is not 8 files');
    });
    return squares;
  }

  function squaresToChunk(squares) {
    var len = DIGIT[squares[62]] + 13 * DIGIT[squares[63]];
    if (len > CHUNK) throw new Error('invalid ChessDB board: chunk length ' + len);
    var n = 0n;
    for (var s = DATA_SQUARES - 1; s >= 0; s--) n = n * 13n + BigInt(DIGIT[squares[s]]);
    var out = new Uint8Array(len);
    for (var i = len - 1; i >= 0; i--) { out[i] = Number(n & 0xFFn); n >>= 8n; }
    if (n !== 0n) throw new Error('invalid ChessDB board: value exceeds chunk length');
    return out;
  }

  function statsFor(payloadBytes) {
    var framed = HEADER + payloadBytes;
    var boards = Math.max(1, Math.ceil(framed / CHUNK));
    return {
      payloadBytes: payloadBytes, framedBytes: framed, boards: boards,
      bytesPerBoard: CHUNK, squaresPerBoard: 64, statesPerSquare: 13,
      bitsPerSquare: Math.log2(13), capacityBytes: boards * CHUNK,
      efficiency: payloadBytes / (boards * CHUNK)
    };
  }

  function encodeBytes(payload) {
    if (!(payload instanceof Uint8Array)) payload = new Uint8Array(payload);
    var framed = frame(payload), fens = [];
    for (var off = 0; off < framed.length; off += CHUNK)
      fens.push(squaresToFen(chunkToSquares(framed.subarray(off, off + CHUNK)), fens.length + 1));
    return { fens: fens, stats: statsFor(payload.length), checksum: crc32(payload).toString(16).padStart(8, '0') };
  }

  function decodeFens(input) {
    var fens = Array.isArray(input) ? input : String(input).split(/\r?\n/).map(function (s) { return s.trim(); }).filter(Boolean);
    if (!fens.length) throw new Error('no FEN boards given');
    var parts = fens.map(function (fen) { return squaresToChunk(fenToSquares(fen)); });
    var total = parts.reduce(function (a, p) { return a + p.length; }, 0);
    var framed = new Uint8Array(total), off = 0;
    parts.forEach(function (p) { framed.set(p, off); off += p.length; });
    if (framed.length < HEADER || String.fromCharCode(framed[0], framed[1], framed[2], framed[3]) !== MAGIC)
      throw new Error('not ChessDB data: bad magic header');
    if (framed[4] !== VERSION) throw new Error('unsupported ChessDB version ' + framed[4]);
    var len = ((framed[5] << 24) | (framed[6] << 16) | (framed[7] << 8) | framed[8]) >>> 0;
    var crc = ((framed[9] << 24) | (framed[10] << 16) | (framed[11] << 8) | framed[12]) >>> 0;
    if (framed.length < HEADER + len) throw new Error('truncated ChessDB data: boards missing');
    var payload = framed.subarray(HEADER, HEADER + len);
    var actual = crc32(payload);
    if (actual !== crc) throw new Error('checksum mismatch: expected ' + crc.toString(16) + ', got ' + actual.toString(16) + ' — a piece was moved');
    return {
      bytes: payload, text: new TextDecoder().decode(payload),
      checksum: crc.toString(16).padStart(8, '0'), checksumOk: true,
      stats: statsFor(len)
    };
  }

  return {
    SYMBOLS: SYMBOLS, CHUNK_BYTES: CHUNK, HEADER_BYTES: HEADER,
    crc32: crc32, statsFor: statsFor, encodeBytes: encodeBytes, decodeFens: decodeFens,
    encodeText: function (text) { return encodeBytes(new TextEncoder().encode(String(text))); },
    encodeJSON: function (obj) { return encodeBytes(new TextEncoder().encode(JSON.stringify(obj))); },
    decodeText: function (input) { return decodeFens(input).text; },
    decodeJSON: function (input) { return JSON.parse(decodeFens(input).text); },
    boardFromFen: fenToSquares, fenFromSquares: squaresToFen
  };
});
