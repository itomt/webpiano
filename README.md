# Web Piano

A simple browser-based piano for playing with your computer keyboard or an on-screen instrument.

https://itomt.github.io/webpiano/

## Features

- Play with computer keyboard controls
- Click or tap the on-screen keys
- Shift octaves across a range of F♯2–G5
- Toggle or hold sustain
- Synthesized piano-like audio using the Web Audio API
- Responsive layout

## Usage

Clone the repository and open `index.html` in a browser:

```bash
git clone https://github.com/itomt/webpiano.git
cd webpiano
```

You can also serve the project locally:

```bash
python -m http.server 8000
```

Then visit `http://localhost:8000`.

## Controls

- **Change octave:** `←` / `→`
- **Toggle sustain:** `Space`
- **Sustain mode:** Switch / Hold
- **Play notes:** Use the keys displayed on the on-screen keyboard

## Files

- `index.html` — Page structure
- `styles.css` — Layout and keyboard styling
- `app.js` — Audio synthesis and piano interactions
