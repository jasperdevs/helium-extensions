# Helium Extensions

Two small extensions for Helium, Chrome and other Chromium browsers. Neither has ads or tracking, and neither can read your sites by default.

## Volume

Turns a tab up to 600%. Sound above 100% goes through a limiter so loud parts don't crackle.

- Pick a preset, drag, scroll, or click the number to type one.
- **Always boost** remembers a site and boosts it by itself every time you come back. Your browser asks for access to that one site, and turning the switch off gives it up.
- Every other boosted tab is listed too, so you can fix a loud one without looking for it.

Always boost works on video and audio players. It can't start by itself on sites that load sound from another server or make it with code, such as some games. The slider still works there.

| Key | Action |
| --- | --- |
| <kbd>Alt</kbd>+<kbd>Shift</kbd>+<kbd>Up</kbd> | Up 25% |
| <kbd>Alt</kbd>+<kbd>Shift</kbd>+<kbd>Down</kbd> | Down 25% |
| <kbd>Alt</kbd>+<kbd>Shift</kbd>+<kbd>0</kbd> | Back to normal |
| <kbd>0</kbd> to <kbd>6</kbd> in the popup | 0% to 600% |
| <kbd>M</kbd> in the popup | Mute |

## Clear Cache

Clears the site you're on and reloads it. Choose cached files, saved settings too, or everything including your sign-in. It can also clear cached files for every site.

| Key | Action |
| --- | --- |
| <kbd>Ctrl</kbd>+<kbd>Q</kbd> | Open |
| <kbd>Alt</kbd>+<kbd>Shift</kbd>+<kbd>C</kbd> | Clear this site's cached files and reload |
| <kbd>1</kbd> to <kbd>3</kbd> in the popup | Pick an option |

## Install

1. Download this repository and unzip it.
2. Open `chrome://extensions` and turn on **Developer mode**.
3. Click **Load unpacked** and choose the `Volume` folder. Do the same for `Clear Cache`.

Keep the folders where they are afterwards. The browser runs the extensions from there.
