# Factory images

One folder per board with the latest release:

| File | What it is |
|---|---|
| `<board>_<version>_<LANGUAGE>_full_0x0.bin` | the complete flash image in one interface language, written at address `0x0`; it erases settings |
| `<board>_<version>_sd.zip` | the files for the SD card (only for boards that use one) |
| `bt_esp32/bt_esp32_<version>_full_0x0.bin` | the Bluetooth module of the P4 (ESP32 DevKit): bootloader at `0x1000`, partition table, application; written without touching its settings (`nvs` at `0x9000`) |

The flasher page (`../`) installs these images from the browser. By hand:
`esptool --chip <chip> -p <port> write-flash 0x0 <file>`.
