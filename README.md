# ChessDB

Store data as chess pieces. By Hanshik Raj Nagula, Founder of Veltrix Solutions.

Each square holds one of 13 states (empty + 12 piece kinds), so a board is
64 base-13 digits. The first 62 squares carry a 28-byte chunk as a big
integer; the last 2 carry the chunk length. Payload is framed with a magic
header, length, and CRC32 checksum, so a moved piece is detected.

Live demo: https://pro451.github.io/chessdb-veltrix/

## CLI

```bash
npx chessdb-veltrix encode data.json > boards.fen
npx chessdb-veltrix decode boards.fen > data.json
echo '{"hello":"chess"}' | npx chessdb-veltrix encode
```

## Library

```js
const ChessDB = require('chessdb-veltrix');
const { fens, stats, checksum } = ChessDB.encodeJSON({ hello: 'chess' });
const obj = ChessDB.decodeJSON(fens); // { hello: 'chess' }
```

## Capacity

- 28 bytes per board, 13-byte frame overhead (magic + version + length + CRC32)
- ~3.7 bits per square; a 1 KB JSON file is 37 boards
- Honest limits: boards are syntactically FEN, not legal chess positions.
  Chess.com would reject them and automating it would risk a ban, so ChessDB
  is a format, not a Chess.com client. For a real database, use a real
  database — this is the flex copy.

MIT license.
