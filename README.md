# Board flasher

A static page that installs firmware on ESP32 boards from the browser (Web Serial, Chrome or Edge on a computer):
https://zergint.github.io/flasher/

- `catalog.json` lists the boards and, for each published version, the files, their addresses, sizes and SHA-256.
- `assets/flash.js` downloads and checks the files, refuses the wrong chip, revision or flash size, and writes them.
  *Update* keeps the settings and is allowed only when the board has the same partition table; *Clean install* erases the flash.
- `factory/` holds the full flash image of each board (and the files for its SD card); the page writes it region by region.
- `update/` holds the over-the-air updates the devices download (see `update/README.md`).
- `licenses/` lists what the firmware is made of.

Run it locally with `python -m http.server 8000` and open http://localhost:8000/ ; test the logic with `node --test`.
On `localhost` only, `?local` reads `local/catalog.json` (not published) to try files before a release.

The page uses [esptool-js](https://github.com/espressif/esptool-js) 0.7.1 and
[spark-md5](https://github.com/satazor/js-spark-md5) 3.0.2, kept in `vendor/` with their licences.
