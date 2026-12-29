// Android 11 still ships with an early WebView on some offline devices.
// Svelte uses String.replaceAll for its static fragment markers.
if (typeof String.prototype.replaceAll !== 'function') {
  Object.defineProperty(String.prototype, 'replaceAll', {
    configurable: true,
    writable: true,
    value: function (this: string, pattern: string | RegExp, sub: string) {
      if (pattern instanceof RegExp) {
        if (!pattern.global) throw new TypeError('Global regular expression required');
        return String(this).replace(pattern, sub);
      }
      return String(this).replace(
        new RegExp(String(pattern).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g'),
        sub,
      );
    },
  });
}
export {};
