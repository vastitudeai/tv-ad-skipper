# TV ad skipper

A [BuildDog](https://github.com/sprintengine/builddog) extension that skips and
mutes YouTube ads on your TVs. It is a page for
[iSponsorBlockTV](https://github.com/dmunozv04/iSponsorBlockTV), the open-source
program that does the skipping.

- Every TV that you linked has its own switch.
- It counts the ads that were skipped or muted in the last seven days.
- You link a TV with the code that its YouTube app shows. The TV can be on any
  network, so it also works at a friend's house.

Nothing is installed on the TV. The computer connects to the YouTube app as a
phone would, and presses Skip for you. It works while the computer is awake.

## What you need

A Mac with BuildDog, and Python 3.11 or newer.

The extension does not install iSponsorBlockTV. Install it once in Terminal, in
the folder where the extension looks for it:

```sh
python3 -m venv ~/.local/share/isponsorblocktv/venv
~/.local/share/isponsorblocktv/venv/bin/pip install iSponsorBlockTV
```

## Install the extension

In BuildDog, open Settings, then Extensions, and install it from this
repository's address and its `extension` folder. Once the community catalogue
lists it, you can also find it under Browse.

Then open TV ad skipper from the rail on the left and press "Link a TV". On the
TV, open YouTube, then Settings, then Link with TV code.

## Good to know

- An ad can still get through now and then.
- If the TV's sound goes to another speaker over AirPlay, muting does not work.
- The program runs apart from BuildDog, so closing BuildDog does not stop it. It
  does not start by itself after the Mac restarts.
- The keys to your TVs stay on your Mac, and the page never sees them. Do not
  share the files in `~/.local/share/isponsorblocktv`, because they hold those keys.
- The extension sends the TV code to YouTube when you link a TV, and nothing
  else. iSponsorBlockTV talks to YouTube, and asks SponsorBlock which parts of a
  video are sponsored.
- This project is not connected with YouTube, Apple or iSponsorBlockTV.

## Development

```sh
npm install
npm run check
```

The extension is in `extension/`. [`AGENTS.md`](AGENTS.md) explains the project,
and [`IDEA.md`](IDEA.md) says what it is for. To release, raise `version` in
`extension/extension.json` and push a tag such as `v0.2.0`.

## Licence

[MIT](LICENSE)
