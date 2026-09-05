# Strumming Machine

Simple browser-based chord/strumming player for singing along. Static site,
vanilla JavaScript, no build step, no backend.

## Features

- Global song settings: title, BPM, beats per tact.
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

## Running locally

Because the app uses ES modules, open it through a local web server rather
than as a `file://` URL:

```
python3 -m http.server 8080
```

Then visit `http://localhost:8080`.

## Hosting on GitHub Pages

1. Push this repo to GitHub.
2. Repo Settings → Pages → Source: deploy from branch `main`, folder `/ (root)`.
3. Your site will be live at `https://<user>.github.io/<repo>/`.

No build step is required — the repo root is served as-is.
