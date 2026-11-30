// Two faults of esptool-js 0.7.1 showed up on a real ESP32-P4 revision 3 board and are worked around here.
import { ESPLoader } from '../vendor/esptool-js/bundle.js';

export class BoardLoader extends ESPLoader {
  // After a change of speed the library asks whether the board is still there by reading address 0x40001000. The P4 has
  // nothing there: the flasher stub hangs on it, and the library concludes that the board was reset. Ask a register
  // that exists instead.
  async isResponsive(attempts = 2) {
    const register = this.chip.EFUSE_BLOCK1_ADDR;
    if (register === undefined) return super.isResponsive(attempts);
    for (let i = 0; i < attempts; i++) {
      try {
        await this.readReg(register, 500);
        return true;
      } catch (error) {
        this.debug(`Responsiveness probe failed: ${error}`);
        this.transport.flushInput();
      }
    }
    return false;
  }

  // The library's readFlash() leaves the closing MD5 packet of the stub in the port, and in a browser the next command
  // then timed out.
  async readFlash(address, size) {
    const params = new Uint8Array(16);
    const view = new DataView(params.buffer);
    [address, size, 0x400, 64].forEach((value, i) => view.setUint32(i * 4, value, true)); // 1 KiB packets
    await this.checkCommand('read flash', this.ESP_READ_FLASH, params);
    const data = new Uint8Array(size);
    for (let got = 0; got < size;) {
      const packet = await this.transport.read(this.FLASH_READ_TIMEOUT);
      data.set(packet.subarray(0, size - got), got);
      got += packet.length;
      const answer = new Uint8Array(4);
      new DataView(answer.buffer).setUint32(0, got, true);
      await this.transport.write(answer);
    }
    const digest = await this.transport.read(this.FLASH_READ_TIMEOUT);
    if (digest.length !== 16) throw new Error('The board did not close the reading as expected');
    return data;
  }
}
