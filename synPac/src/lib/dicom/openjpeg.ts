import { decode as decodeJ2K } from "@abasb75/openjpeg";

let decodeQueue: Promise<void> = Promise.resolve();

const runDecodeExclusively = async <T>(
  task: () => Promise<T>,
): Promise<T> => {
  const previous = decodeQueue.catch(() => undefined);
  let release!: () => void;
  decodeQueue = new Promise<void>((resolve) => {
    release = resolve;
  });

  await previous;

  try {
    return await task();
  } finally {
    release();
  }
};

export const decodeJ2KBytes = async (
  encodedBytes: ArrayBuffer,
): Promise<Uint8Array> =>
  runDecodeExclusively(async () => {
    const decoded = await decodeJ2K(encodedBytes);
    const source = new Uint8Array(decoded.decodedBuffer);

    if (source.byteLength === 0) {
      throw new Error("J2K decoder returned empty pixel data");
    }

    const copy = new Uint8Array(source.byteLength);
    copy.set(source);
    return copy;
  });
