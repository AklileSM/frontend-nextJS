/** Names that devices give themselves over USB, made readable: "Arashi Vision Insta360 X4" is
 *  "Insta360 X4" and "Intel(R) RealSense(TM) Depth Camera 435i" is "Intel RealSense Depth Camera
 *  435i". A name a person typed has none of this in it, so it stays as it is. */

/** For a sentence with a device name in it, such as a chat answer or a robot step. */
export function plainDeviceText(text: string): string {
  return text
    .replace(/\s?\((R|TM|C)\)|[®™©]/gi, '')
    // The company behind Insta360; the robot puts maker and product together.
    .replace(/\bArashi Vision(?: Inc\.?)?\s+(?=Insta360)/gi, '');
}

/** For a name on its own. */
export function deviceName(raw: string): string {
  // Linux cuts a camera's name off after 31 characters, usually in the middle of a word.
  const whole = raw.length === 31 && raw.includes(' ') && /\((R|TM)\)/i.test(raw) ? raw.slice(0, raw.lastIndexOf(' ')) : raw;
  const name = plainDeviceText(whole)
    .replace(/\s*\([0-9a-f]{4}:[0-9a-f]{4}\)/gi, '') // a USB id
    .replace(/,?\s+(Co\.?,?\s*Ltd\.?|Inc\.?|Corp\.?|Corporation|GmbH|LLC)(?=\s|$)/g, '')
    .replace(/^([A-Za-z]{3,}) \1\b/, '$1') // "Logitech Logitech Webcam"
    .replace(/\s{2,}/g, ' ')
    .trim();
  return name || raw;
}
