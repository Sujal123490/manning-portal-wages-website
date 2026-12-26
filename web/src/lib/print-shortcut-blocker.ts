/**
 * Installs the application-level Ctrl+P / Cmd+P blocker.
 *
 * This intentionally does not replace window.print(): generated PDF reports
 * opened in their own browsing context retain their existing print workflow.
 */
export function installPrintShortcutBlocker(target: EventTarget): () => void {
  const handleKeyDown: EventListener = (event) => {
    const keyboardEvent = event as KeyboardEvent;
    const isPrintShortcut =
      (keyboardEvent.ctrlKey || keyboardEvent.metaKey) &&
      (keyboardEvent.key.toLowerCase() === 'p' || keyboardEvent.code === 'KeyP');

    if (!isPrintShortcut) return;

    keyboardEvent.preventDefault();
    keyboardEvent.stopImmediatePropagation();
  };

  const captureOptions: AddEventListenerOptions = { capture: true };
  target.addEventListener('keydown', handleKeyDown, captureOptions);

  return () => {
    target.removeEventListener('keydown', handleKeyDown, captureOptions);
  };
}
