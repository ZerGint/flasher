# Over-the-air updates

One folder per board. A device reads `stable.json` of its board and downloads the application for its interface language:

```
update/<board>/stable.json
update/<board>/<version>/<LANGUAGE>/firmware.bin
```

`stable.json` (schema 2):

```json
{
  "schema": 2,
  "channel": "stable",
  "board": "waveshare-p4-4.3",
  "chip": "esp32p4",
  "variants": {
    "EN": {
      "language": "EN",
      "version": "1.1.0",
      "release_id": "1.1.0-EN-<first 8 characters of the SHA-256>",
      "build": "<source revision>-EN",
      "board": "waveshare-p4-4.3",
      "chip": "esp32p4",
      "size": 0,
      "sha256": "<SHA-256 of firmware.bin>",
      "url": "https://raw.githubusercontent.com/ZerGint/flasher/main/update/waveshare_p4_4.3/1.1.0/EN/firmware.bin"
    }
  }
}
```

An application only: the bootloader, partition table, assets and other applications are not changed by such an update.
The third-party notices of every version are in `../licenses/`.

ES3C40P and ES3C28P also have `changes-<LANGUAGE>.txt`, the history of changes shown in the update window: a line with a
version alone, then its changes, the newest version first, at most 8 KiB. From the release after 1.3.12 on a device shows
every version newer than its own. Without the file, or while it does not know the offered version yet, the device shows
`notes` of the variant, so `notes` is still filled in.

`guition_jc4880p443c` (Guition JC4880P443C, ESP32-P4): the assistant only leaves a request; the board's mini OS downloads the
file to the SD card, checks its size and SHA-256 and writes it. The application partition there is 8 MB.

`variants` is empty until the first update of a board is published; a device reading it has nothing to install and reports that it could not check.
`node --test` checks every manifest against the rules of the device and the files it names.
