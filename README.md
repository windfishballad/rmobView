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

### Explanations

http://localhost:8000/learn explains reset mobility and how the tables are made, with lines to play through. The lines are in `learn.json`, made from the tables by `python3 makelearn.py > learn.json`. It stops if a line is not the one its comments were written for.

### Public site

`public/install.sh` puts the tablebase page, the explanations and the downloads on the internet, without the games:

1. Get a domain name and point it (`A` record) to the address of this computer.
2. `public/publish.sh` copies the tables to `/mnt/ssd-1/public`, with their checksums. The site only uses this folder, so that tables being generated are not published.
3. `sudo public/install.sh example.org www.example.org`

It installs [Caddy](https://caddyserver.com), which handles HTTPS, copies the site to `/opt/rmobtables`, runs it as a system service with its own user, and opens ports 80 and 443. Run it again to update the site. After adding tables, run `public/publish.sh`, then `sudo systemctl restart rmobtables`. To take it down: `sudo systemctl disable --now caddy rmobtables`.

`pieces.svg` comes from cutechess (C. Burnett and others, CC BY-SA 3.0).
