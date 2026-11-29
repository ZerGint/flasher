export const TEXT = {
  ru: {
    title: 'Прошивка плат',
    lead: 'Прошивка устанавливается прямо из браузера по USB. Нужен Chrome или Edge на компьютере.',
    stepBoard: 'Выберите плату',
    stepLanguage: 'Выберите язык прошивки',
    languageHint: 'Язык интерфейса устройства. Кнопки RU и EN вверху меняют только язык этой страницы.',
    noLanguage: 'Прошивка на этом языке ещё не выложена.',
    stepMode: 'Выберите режим',
    stepFlash: 'Подключите плату и прошейте',
    soon: 'скоро',
    version: 'версия',
    update: 'Обновить',
    updateHint: 'Настройки, Wi-Fi и геймпады сохраняются. Для платы, на которой уже стоит эта прошивка.',
    full: 'Чистая установка',
    fullHint: 'Вся память платы стирается. Для первой установки или если обновление не помогло.',
    connect: 'Подключить и прошить',
    howto: 'Подключите плату кабелем USB, нажмите кнопку и выберите её порт в списке.',
    noRelease: 'Для этой платы прошивка ещё не выложена.',
    noSerial: 'Этот браузер не умеет работать с USB-портом. Откройте страницу в Chrome или Edge на компьютере.',
    confirmFull: 'Вся память платы будет стёрта: настройки, Wi-Fi, привязка к серверу. Продолжить?',
    downloading: 'Скачиваю',
    connecting: 'Подключаюсь к плате…',
    checking: 'Проверяю плату…',
    erasing: 'Стираю память, это занимает несколько минут. Не отключайте кабель.',
    keepCable: 'Записываю. Не отключайте кабель.',
    writing: 'Записываю',
    done: 'Готово. Плата перезагружается.',
    files: 'Файлы и исходный код',
    sdArchive: 'Файлы для SD-карты',
    sdNone: 'архив для SD-карты появится вместе с прошивкой',
    licenses: 'Лицензии компонентов',
    sources: 'Исходный код эмуляторов',
    log: 'Журнал',
    footer: 'Прошивка бесплатная и поставляется без каких-либо гарантий. Эмуляторы Mega Drive и SNES разрешено распространять только некоммерчески. Проект не связан с Waveshare, Nintendo и Sega. Игры и BIOS приставок не прилагаются.',
    errors: {
      download: 'Не удалось скачать файл прошивки',
      checksum: 'Скачанный файл повреждён',
      chip: 'Это другая плата: на ней чип',
      revision: 'Эта ревизия чипа не поддерживается',
      flashSize: 'На плате недостаточно флеш-памяти',
      layout: 'Разметка памяти на плате другая. Обновление здесь не подходит: выберите «Чистую установку».',
      unknown: 'Ошибка',
    },
    untouched: 'На плату ничего не записано.',
    interrupted: 'Запись прервана, плата может не загрузиться. Проверьте кабель и повторите «Чистую установку».',
  },
  en: {
    title: 'Board flasher',
    lead: 'The firmware is installed straight from the browser over USB. You need Chrome or Edge on a computer.',
    stepBoard: 'Choose your board',
    stepLanguage: 'Choose the firmware language',
    languageHint: 'The language of the device interface. The RU and EN buttons at the top change only this page.',
    noLanguage: 'No firmware in this language has been published yet.',
    stepMode: 'Choose a mode',
    stepFlash: 'Connect the board and flash',
    soon: 'coming soon',
    version: 'version',
    update: 'Update',
    updateHint: 'Keeps settings, Wi-Fi and gamepads. For a board that already runs this firmware.',
    full: 'Clean install',
    fullHint: 'Erases the whole memory of the board. For the first installation, or if an update did not help.',
    connect: 'Connect and flash',
    howto: 'Plug the board in with a USB cable, press the button and pick its port in the list.',
    noRelease: 'No firmware has been published for this board yet.',
    noSerial: 'This browser cannot use a USB serial port. Open the page in Chrome or Edge on a computer.',
    confirmFull: 'The whole memory of the board will be erased: settings, Wi-Fi, server activation. Continue?',
    downloading: 'Downloading',
    connecting: 'Connecting to the board…',
    checking: 'Checking the board…',
    erasing: 'Erasing the memory, this takes a few minutes. Do not unplug the cable.',
    keepCable: 'Writing. Do not unplug the cable.',
    writing: 'Writing',
    done: 'Done. The board is restarting.',
    files: 'Files and source code',
    sdArchive: 'Files for the SD card',
    sdNone: 'the SD card archive will come with the firmware',
    licenses: 'Component licences',
    sources: 'Emulator source code',
    log: 'Log',
    footer: 'The firmware is free and comes with no warranty of any kind. The Mega Drive and SNES emulators may only be distributed non-commercially. This project is not affiliated with Waveshare, Nintendo or Sega. No games or console BIOS are included.',
    errors: {
      download: 'A firmware file could not be downloaded',
      checksum: 'A downloaded file is damaged',
      chip: 'This is a different board: its chip is',
      revision: 'This chip revision is not supported',
      flashSize: 'The board does not have enough flash memory',
      layout: 'The memory layout on the board is different. An update does not fit here: choose “Clean install”.',
      unknown: 'Error',
    },
    untouched: 'Nothing was written to the board.',
    interrupted: 'Writing was interrupted and the board may not start. Check the cable and run “Clean install” again.',
  },
};

// firmware languages, each written in itself
export const LANGUAGE_NAMES = { RU: 'Русский', EN: 'English' };

export function initialLanguage() {
  try {
    const saved = localStorage.getItem('lang');
    if (saved === 'ru' || saved === 'en') return saved;
  } catch { /* storage may be unavailable */ }
  return (navigator.language || '').toLowerCase().startsWith('ru') ? 'ru' : 'en';
}

export function rememberLanguage(lang) {
  try { localStorage.setItem('lang', lang); } catch { /* storage may be unavailable */ }
}
