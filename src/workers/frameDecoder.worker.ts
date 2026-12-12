interface DecodeRequest {
  id: number;
  key: string;
  url: string;
}

const activeControllers = new Map<string, AbortController>();

self.onmessage = async (event: MessageEvent<DecodeRequest>) => {
  const { id, key, url } = event.data;

  const existing = activeControllers.get(key);
  if (existing) {
    existing.abort();
  }

  const controller = new AbortController();
  activeControllers.set(key, controller);

  try {
    const response = await fetch(url, { signal: controller.signal });
    if (!response.ok) {
      throw new Error(`HTTP ${response.status} for ${url}`);
    }
    const blob = await response.blob();
    const bitmap = await createImageBitmap(blob, {
      imageOrientation: 'flipY',
      premultiplyAlpha: 'none',
    });

    activeControllers.delete(key);
    self.postMessage(
      { id, key, bitmap },
      { transfer: [bitmap] }
    );
  } catch (err) {
    activeControllers.delete(key);
    if (err instanceof DOMException && err.name === 'AbortError') {
      self.postMessage({ id, key, aborted: true });
      return;
    }
    self.postMessage({
      id,
      key,
      error: err instanceof Error ? err.message : 'Frame decode failed',
    });
  }
};
