// Chromium's android_webapps_strings_ko.xtb changed the menu label in M150.
export function installGuide(
  ua: string,
  platform: string,
  touchPoints: number,
) {
  const ios =
    /iPad|iPhone|iPod/.test(ua) || (platform === "MacIntel" && touchPoints > 1);
  const embedded = /KAKAOTALK|Instagram|FBAN|FBAV|; wv\)/i.test(ua);
  const android = /Android/.test(ua);
  const chrome =
    android &&
    !embedded &&
    !/SamsungBrowser|EdgA|OPR\/|Whale|Firefox|MiuiBrowser/.test(ua)
      ? Number(/Chrome\/(\d+)/.exec(ua)?.[1]) || null
      : null;
  const safari =
    ios &&
    !embedded &&
    !/CriOS|FxiOS|EdgiOS|OPiOS/.test(ua) &&
    /Safari\//.test(ua)
      ? /Version\/(\d+)(?:\.(\d+))?/.exec(ua)
      : null;
  // Safari on newer iPhones may freeze the OS token at 18.x.
  const version = safari ?? (ios ? /OS (\d+)[_.](\d+)/.exec(ua) : null);
  const major = Number(version?.[1]) || null;
  const unsupported =
    !!major && (major < 16 || (major === 16 && Number(version?.[2] ?? 0) < 4));
  return { ios, embedded, chrome, safari: safari?.[1], major, unsupported };
}
