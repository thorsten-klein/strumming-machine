# Strumming Machine

Simple browser-based chord/strumming player for singing along. Static site,
vanilla JavaScript, no build step, no backend.

## Features

- Global song settings: title, BPM, beats per tact.
- Time signature for the whole song (Time dropdown), or per tact.
  Patterns exist for 2/4, 3/4, 4/4, 5/4, 6/8, 7/8, 9/8 and 12/8; each
  tact's pattern list shows the fitting ones first. Accents follow the
  time signature (e.g. 6/8 = 3+3, 7/8 = 2+2+3).
- Per-tact editing: chord root, quality, inversion, octave, strumming pattern.
- Built-in strumming patterns plus a pattern editor to build and name your own
  (click a step to cycle Down / Up / Mute / Rest).
- `−` / `+` buttons next to each tact's pattern dropdown to quickly cycle
  through patterns and audition how they sound on that chord.
- Copy a tact as a **hard copy** (independent) or a **symbolic link** (stays
  in sync with the source — editing one edits every linked copy).
- Play the whole song with the currently-playing tact highlighted.
- Autosaves to the browser (`localStorage`); Export/Import as JSON to back up
  or move a song between browsers.
- Chords are synthesized with the Web Audio API — no audio files needed.
  - Guitar: physical string model. Strings ring until hit again. Strums
    spread over time; upstrokes mostly hit the high strings. Mutes damp
    the strings.
  - Piano: struck-string model with beating strings and a natural fade.
    The pedal holds each tact; the last notes ring out.

## Running locally

Because the app uses ES modules, open it through a local web server rather
than as a `file://` URL:

```
./serve.sh
```

Then visit `http://localhost:8232`. The script tells the browser not to
cache, so a normal reload always shows your latest changes. (Plain
`python3 -m http.server` also works, but then use a hard reload:
Ctrl+Shift+R.)

## Hosting on GitHub Pages

1. Push this repo to GitHub.
2. Repo Settings → Pages → Source: deploy from branch `main`, folder `/ (root)`.
3. Your site will be live at `https://<user>.github.io/<repo>/`.

No build step is required — the repo root is served as-is.
