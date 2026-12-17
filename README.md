# Dotty

A drawing app for children from 4 to 8. Draw with a finger, colour in sketches or take a photo, see how the label will
look, and print it as a sticker on a NIIMBOT B1 or B21 over Bluetooth.

![The app on a phone](docs/look/phone.png)

**Open it: https://armen181.github.io/dotty/** (try printing without a printer: https://armen181.github.io/dotty/?sim=1)

- Printing needs Chrome on Android or a computer. On Linux, pair the printer in the system's Bluetooth settings first. On iPhone and iPad it needs Safari with the beacio extension.
- Drawings stay on the device. There are no accounts, no tracking and no ads.
- Armenian, English, Russian and German.

## Run it

```sh
npm install
npm run dev     # on this computer
npm run lan     # for phones and tablets on the same Wi-Fi, over https
npm run build && npm test && npm run test:browser
```

`SPEC.md` describes the whole app, and `PROGRESS.md` what is built.

## Licences

The sketches and icons are from [OpenMoji](https://openmoji.org), CC BY-SA 4.0, partly modified. Printing uses
[niimbluelib](https://github.com/MultiMote/niimbluelib), MIT. The full list is in `public/licenses.txt`.
Dotty is not connected with or approved by NIIMBOT.
