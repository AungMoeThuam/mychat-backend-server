import { createHmac, timingSafeEqual } from "crypto";

const HOUR = 60 * 60 * 1000;
const LINK_LIFETIME = 24 * HOUR;

function sign(fileName: string, expires: string) {
  return createHmac("sha256", process.env.SECRETKEY)
    .update(`chat-file:${fileName}:${expires}`)
    .digest("hex");
}

// Creates a link to a chat file that works for at least 24 hours. The expiry is
// rounded up to the hour, so browsers can reuse a file they already downloaded.
function createFileLink(fileName: string) {
  const expires = String(Math.ceil(Date.now() / HOUR) * HOUR + LINK_LIFETIME);
  return `/resources/chats/${encodeURIComponent(
    fileName
  )}?expires=${expires}&signature=${sign(fileName, expires)}`;
}

function isValidFileLink(
  fileName: string,
  expires: unknown,
  signature: unknown
) {
  if (typeof expires !== "string" || typeof signature !== "string")
    return false;
  if (!(Number(expires) > Date.now())) return false;

  const expected = Buffer.from(sign(fileName, expires));
  const received = Buffer.from(signature);
  return (
    expected.length === received.length && timingSafeEqual(expected, received)
  );
}

export { createFileLink, isValidFileLink };
