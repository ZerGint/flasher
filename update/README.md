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

`variants` is empty until the first update of a board is published; a device reading it has nothing to install and reports that it could not check.
`node --test` checks every manifest against the rules of the device and the files it names.
