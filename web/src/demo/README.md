# Front page demo recording

The front page plays `genie-demo.mp4` from this folder (without one it shows a still chat). The current recording is the real app with the real model, uncut and at normal speed. To replace it, save a new one under the same name, update the poster, and rebuild.

- `genie-demo.mp4` (H.264, plays everywhere). Optionally also `genie-demo.webm`.
- `poster.webp` or `poster.jpg`: the first frame, shown while the video loads.
- Best shape: a phone screen, upright, 390 × 844 or the same proportions. A sideways recording also works; it is shown without the phone frame.
- No sound (it plays muted), about 30 seconds, under 4 MB.

Shrink a recording:

```bash
ffmpeg -i recording.mov -an -vf "scale=780:-2,fps=30" -c:v libx264 -crf 28 -preset slow -pix_fmt yuv420p -movflags +faststart web/src/demo/genie-demo.mp4
ffmpeg -i web/src/demo/genie-demo.mp4 -frames:v 1 web/src/demo/poster.jpg
```
