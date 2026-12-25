# rmobView

Shows cutechess games running on this server in a web browser: board, clocks, moves, evaluations, tablebase hits and the reset mobility accrual.

Start it (it goes on if the SSH connection is lost):

    tmux new-session -d -s rmobview 'cd ~/rmobView && python3 server.py'

Then open http://localhost:8000. VS Code forwards the port. Without it, connect with `ssh -L 8000:localhost:8000 user@server`.

- It shows all the `*live*.json` files of the home folder, so give each match its own `-livepgnout` name containing `live`. Another folder: `python3 server.py FOLDER`. Another port: `-p PORT`.
- Keys: left and right arrows, Home, End, and `f` to flip the board.
- The accrual is written from White's side, like the `RmobScore` tag.
- If the game has a `Komi` tag, the komi is shown, and its winner at the end.
- Stop it with `tmux kill-session -t rmobview`.

## Tablebases

http://localhost:8000/tables shows what the reset mobility tablebases say about a position: the outcome with best play, the result of each move, the best line, and the statistics of each table with its longest positions.

- It needs `librmobprobe.so`: run `make` in `~/rmobProbe`. Another place: `--library FILE`.
- Folders of the tables: `--tables /tables/rMob:/tables/dto:/tables/xtra`, or the `RMOB_PATH` environment variable. Restart the server after adding tables.
- A position can be linked: `/tables?fen=FEN&accrual=G12.5` (`-G12.5` if Black has it).
- `stats.json` is made from the output of rmobTB: `python3 makestats.py LOG... > stats.json`.

`pieces.svg` comes from cutechess (C. Burnett and others, CC BY-SA 3.0).
