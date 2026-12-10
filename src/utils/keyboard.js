export function isImeEvent(event) {
  const native = event.nativeEvent || event;
  return native.isComposing || native.keyCode === 229;
}
