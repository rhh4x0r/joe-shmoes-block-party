# Joe Shmoes: Block Party

A single-player browser arcade game where three giant Joes race to smash the city before time runs out. Choose a character, climb buildings, dodge rooftop defenses, and chain attacks for a high score.

## Play locally

No build step or dependencies are required.

```bash
python3 -m http.server 8000
```

Open [http://localhost:8000](http://localhost:8000).

## Controls

- `WASD` / arrow keys: move and climb
- `Space`: jump
- `J` / `K`: punch and kick
- `L`: character special
- `P`: pause
- `R`: restart

Touch controls are included for mobile play.

## Project structure

- `index.html`, `styles.css`, `game.js`: the main game
- `assets/joes/`: character artwork
- `asciline.js`, `joe-sprites.js`: rendering and sprite data
- `pixi/`: alternate Pixi-based prototype

Character artwork is based on Joe Shmoe assets. See `ASCILINE-LICENSE.txt` for the included ASCIILINE license information.
