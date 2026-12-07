# ❄️ Snowfall

Play piano notes with your hands in front of your webcam while snow falls on screen.
Hold a hand shape and the note keeps ringing. Change the shape and it moves to the next note.
Record clips with Photo Booth–style effects and a beauty filter.

**Live demo:** https://imsoniiyaa.github.io/piano/

---

## Features

- **Hand gesture piano:** 8 hand shapes play Do Re Mi Fa Sol La Si Do (C4 to C5)
- **Sustained notes:** a note rings as long as you hold the shape and fades out when you let go
- **Snowfall:** snow falls over your camera
- **Recording:** record video with the piano sound, then preview, save, or delete clips
- **Effects:** Sepia, Black & White, Pop, X-Ray, Glow, Comic, plus hearts (Lovestruck) and birds (Dizzy) circling your head
- **Beauty filter:** bigger eyes, slimmer V-line jaw, smoother skin
- **Runs in the browser or as a Mac app:** no server, and the camera never leaves your computer

## Hand shapes

| Note | Hand shape | Fingers up |
|------|------------|------------|
| Do | ✊ Fist | none |
| Re | ☝️ One finger | index |
| Mi | ✌️ Two fingers | index, middle |
| Fa | 🤟 Three fingers | index, middle, ring |
| Sol | 🖐️ Open hand | all five |
| La | 🤘 Rock sign | index, pinky |
| Si | 🤙 Call me | thumb, pinky |
| Do (high) | 🫲 L shape | thumb, index |

- To play the **same note twice**, flick your hand down quickly, or drop it out of view and bring it back.
- Keyboard keys **A S D F G H J K** also play the notes. Hold a key to hold its note.

## How to run

### Option 1: GitHub Pages
Open the live demo link above and allow camera access.

### Option 2: Locally
1. Clone the repo:
   ```bash
   git clone https://github.com/imsoniiyaa/piano.git
   cd piano
   ```
2. Serve the folder with a local server. Opening `index.html` directly does not work because the script is an ES module.
   - **VS Code:** install the **Live Server** extension, right-click `index.html`, then choose **Open with Live Server**
   - **Python:**
     ```bash
     python3 -m http.server 8000
     ```
     Then open http://localhost:8000
3. Allow camera access, then **click once anywhere** to turn on sound. Browsers block audio until you interact with the page.

Chrome is recommended.

### Option 3: Mac app (Electron)
Snowfall also runs as a desktop app with its own window and Dock icon.

**Requirements:** [Node.js](https://nodejs.org) (LTS)

1. Install dependencies:
   ```bash
   npm install
   ```
2. Run it in development mode:
   ```bash
   npm start
   ```
   Allow camera access when macOS asks. Press `Cmd + R` to reload after editing files.
3. Build `Snowfall.app`:
   ```bash
   npm run package
   ```
   The app is created at `out/Snowfall-darwin-arm64/Snowfall.app`. Drag it into your **Applications** folder.

**First launch:** the app isn't signed with an Apple Developer ID, so macOS may block it. Right-click `Snowfall.app` and choose **Open**, or go to **System Settings → Privacy & Security** and click **Open Anyway**.

**Intel Mac:** change `--arch=arm64` to `--arch=x64` in the `package` script in `package.json`.

| File | Purpose |
|------|---------|
| `main.js` | Opens the app window and allows camera access |
| `extend-info.plist` | Camera permission message required by macOS |
| `icons/snowfall.icns` | App icon |

## Controls

| Button | What it does |
|--------|--------------|
| **Beauty** (bottom left) | Turns the face retouch on or off |
| **● Record** (center) | Starts a 3-second countdown, then records. Click again to stop. |
| **Effects** (bottom right) | Opens the 3 × 3 effects picker |
| Clip in the strip | Hover to preview, click to save, **×** to delete |

## Customize

All settings live at the top of `script.js`.

### Settings (`CFG`)
```javascript
sustain: true,      // false = one piano strike instead of a held note
snowflakes: 160,    // 0 = no snow
countdown: 3,       // seconds before recording starts
orbitCount: 6,      // how many hearts / birds
orbitHeight: 0.35,  // how high above your head they circle
eyeSize: 0.22,      // bigger eyes (0 = off)
faceSlim: 0.10,     // slimmer jaw (0 = off)
skinSmooth: 0.6,    // smoother skin (0 = off)
```

### Hand shapes (`SHAPES`)
Each row is `[thumb, index, middle, ring, pinky]`, where `1` means the finger is up and `0` means it is folded.
```javascript
[1,1,0,0,0]  // Do (high) - L shape
```

### Effects (`EFFECTS`)
```javascript
{ name: 'Sepia', filter: 'sepia(1)' },                    // any CSS filter
{ name: 'Glow', filter: 'none', glow: true },             // dreamy glow
{ name: 'Lovestruck', filter: 'none', orbit: ['💖'] },     // emoji circling your head
{ name: 'Dizzy', filter: 'none', orbit: ['🐦'], facing: 'left' },
```

### Colors
Edit the variables in `:root` at the top of `style.css`.

## Troubleshooting

- **Balloons, thumbs-up, or lasers appear on their own (macOS)**
  This is macOS's camera Reactions feature, not this app. With the camera on, open **Control Center → Video Effects** and turn off **Reactions**.
- **No sound**
  Click anywhere on the page once.
- **A hand shape isn't recognized**
  Use good lighting and face your palm toward the camera. If the thumb is misread, adjust `thumbOut` in `CFG`.
- **The page is blank after editing**
  Usually a missing comma or bracket. Open the console with `Cmd + Option + J` to see which line has the error.

## Built with

- [MediaPipe Tasks Vision](https://developers.google.com/mediapipe/solutions/vision/hand_landmarker) for hand and face landmarks
- Web Audio API for the piano sound
- Canvas, WebGL, and MediaRecorder for the camera, effects, beauty filter, and recording
- Plain HTML, CSS, and JavaScript, with no build step for the web version
- [Electron](https://www.electronjs.org) and [Electron Packager](https://github.com/electron/packager) for the Mac app

## Privacy

Everything runs locally in your browser. Camera video and recordings are never uploaded.