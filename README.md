# Board flasher

A static page that installs firmware on ESP32 boards from the browser (Web Serial, Chrome or Edge on a computer):
https://zergint.github.io/flasher/

- `catalog.json` lists the boards and, for each published version, the files, their addresses, sizes and SHA-256.
- `assets/flash.js` downloads and checks the files, refuses the wrong chip, revision or flash size, and writes them.
  *Update* first compares the board with the release (the chip computes MD5 of each region), writes only the chosen parts
  (downloaded as ranges of the full image) and can switch the XiaoZhi slot the board starts; it keeps the settings and needs
  the same partition table. *Clean install* erases the flash.
- `assets/loader.js` corrects two faults of esptool-js seen on ESP32-P4 (the check after a change of speed, reading flash).
- `assets/board.js` is that check: partition table, boot choice (`otadata`) and the differences.
- `factory/` holds the full flash image of each board (and the files for its SD card); the page writes it region by region.
- `update/` holds the over-the-air updates the devices download (see `update/README.md`).
- `licenses/` lists what the firmware is made of.
- `builds.html` shows finished devices, one section per build; their files (enclosure models, board files, drawings)
  live in `hardware/<board>/`, apart from `factory/`, so a firmware release does not replace them. They are licensed
  CC BY-NC 4.0; each archive carries its own notice.
- `support.html` links to Boosty and lists the supporters: add one `<li>` per nickname in `ul.supporters`.
- `about-<family>.html` describes the firmware, `changes-<family>.html` collects the changes of every version (a new one
  goes on top). The P4 board has its own pair (`p4`), the two S3 boards share one (`s3`); a board names it in `pages`.

Run it locally with `python -m http.server 8000` and open http://localhost:8000/ ; test the logic with `node --test`. After a change in `assets/*.js` or `assets/style.css` run `node tools/stamp.mjs`.
On `localhost` only, `?local` reads `local/catalog.json` (not published) to try files before a release, with a warning on
the page; without such a file the release is shown.

The page uses [esptool-js](https://github.com/espressif/esptool-js) 0.7.1 and
[spark-md5](https://github.com/satazor/js-spark-md5) 3.0.2, kept in `vendor/` with their licences.
