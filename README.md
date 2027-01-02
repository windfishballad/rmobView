# rmobView

The reset mobility tablebases in a web browser, how they are made, and the public site which shows them. The viewer of live games is another project, rmobLive.

Reset mobility was invented by Aloril of the TCEC, the Top Chess Engine Championship: see [R-Mobility](https://wiki.chessdom.org/R-Mobility) on the TCEC wiki. The generated tablebases can be browsed and downloaded at [rmob.ai](https://rmob.ai).

Start it (it goes on if the SSH connection is lost):

    tmux new-session -d -s rmobview 'cd ~/rmobView && python3 server.py'

Then open http://localhost:8000. VS Code forwards the port. Without it, connect with `ssh -L 8000:localhost:8000 user@server`. Another port: `-p PORT`. Stop it with `tmux kill-session -t rmobview`.

The first page, `home.html`, says what reset mobility is and leads to the others.

## Tablebases

http://localhost:8000/tables shows what the reset mobility tablebases say about a position: the outcome with best play, the result of each move, the best line, and the statistics of each table with its longest positions.

- It needs `librmobprobe.so`: run `make` in `~/rmobProbe`. Another place: `--library FILE`.
- Folders of the tables: `--tables /tables/rMob:/tables/dto:/tables/xtra`, or the `RMOB_PATH` environment variable. Restart the server after adding tables.
- A position can be linked: `/tables?fen=FEN&accrual=G12.5` (`-G12.5` if Black has it).
- `stats.json` is made from the output of rmobTB: `python3 makestats.py LOG... > stats.json`.

### Explanations

http://localhost:8000/learn explains reset mobility, and http://localhost:8000/making how the tables are made, both with lines to play through. The lines are in `learn.json`, made from the tables by `python3 makelearn.py > learn.json`. It stops if a line is not the one its comments were written for. http://localhost:8000/endgames shows two famous endgames in the same way, with the same script and file, and http://localhost:8000/puzzles has positions where the reader plays the moves on the board (`data-puzzle`).

### Scoring chess with reset mobility

http://localhost:8000/scoring explains what reset mobility can do for computer and human chess, with graphs of games of mobFish and mobLa: results and points against the evaluation of the normal Stockfish and Leela, and games with a komi. The numbers are in `scoring.json`, made by `python3 makescoring.py FOLDER > scoring.json`. Run it again when there are more games: the page needs no other change.

### Public site

`public/install.sh` puts the tablebase page, the explanations and the downloads on the internet:

1. Get a domain name and point it (`A` record) to the address of this computer.
2. `public/publish.sh` copies the tables to `/mnt/ssd-1/public`, with their checksums. The site only uses this folder, so that tables being generated are not published.
3. `sudo public/install.sh example.org www.example.org`

It installs [Caddy](https://caddyserver.com), which handles HTTPS, copies the site to `/opt/rmobtables`, runs it as a system service with its own user, and opens ports 80 and 443. Run it again to update the site. After adding tables, run `public/publish.sh`, then `sudo systemctl restart rmobtables`. To take it down: `sudo systemctl disable --now caddy rmobtables`.

## License

MIT, see [LICENSE](LICENSE), for the code, the text of the pages, the tablebases and the other data. `public/install.sh` puts the license next to the downloads too.

`pieces.svg` has another license: it comes from cutechess (C. Burnett and others, CC BY-SA 3.0).
