# TV ad skipper

A dashboard for iSponsorBlockTV on this Mac. It shows every TV that was linked,
with a switch for each, and how many ads were skipped or muted in the last seven
days. Clicking a TV's name renames or removes it. "Link a TV" takes the code
from the TV's YouTube app, and suggests the names of the Apple TVs on the Wi-Fi.

- Its one permission is `storage:own`, for the counts. Its worker runs `ps` and
  `dns-sd`, and starts and stops the program.
- The program lives in `~/.local/share/isponsorblocktv` and is installed separately.
- The program runs apart from BuildDog, so closing BuildDog does not stop it.
- It never keeps the Mac awake, and it does not start the program at login.
- A TV's screen id works like a key, so it stays in the worker and never reaches the page.
