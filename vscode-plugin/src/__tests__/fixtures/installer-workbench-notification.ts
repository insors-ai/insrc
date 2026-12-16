import { readFile } from 'node:fs/promises';
import type { InstallerOfferDispatch } from './installer-terminal-discovery.js';

/** Click the exact visible offer in the disposable qualification window. */
export async function clickVSCodeUpgradeOffer(
  rendererPortFile: string, previous: string, candidate: string, dispatch: InstallerOfferDispatch,
): Promise<boolean> {
  const [port] = (await readFile(rendererPortFile, { encoding: 'utf8', signal: dispatch.signal })).split('\n', 1);
  if (!port || !/^\d{1,5}$/.test(port) || Number(port) < 1 || Number(port) > 65535) {
    throw new Error('The isolated VS Code renderer port file is invalid');
  }
  const response = await fetch(`http://127.0.0.1:${port}/json/list`, { signal: dispatch.signal });
  if (!response.ok) throw new Error('The isolated VS Code renderer target list is unavailable');
  const targets = await response.json() as Array<{ type: string; url: string; webSocketDebuggerUrl: string }>;
  const workbench = targets.filter(target => target.type === 'page' && target.url.startsWith('vscode-file://vscode-app/')
    && target.url.endsWith('/workbench/workbench.html'));
  if (workbench.length === 0) return false;
  if (workbench.length !== 1) throw new Error('The isolated VS Code renderer has multiple workbench targets');
  const endpoint = new URL(workbench[0]!.webSocketDebuggerUrl);
  if (endpoint.origin !== `ws://127.0.0.1:${port}` || !/^\/devtools\/page\/[0-9a-f]+$/i.test(endpoint.pathname)) {
    throw new Error('The isolated VS Code workbench has an unexpected renderer endpoint');
  }

  const prompt = `Open the installer terminal to upgrade insrc from ${previous} to ${candidate}?`;
  const expression = `(() => {
    const expired = () => performance.timeOrigin + performance.now() >= ${dispatch.expiresAt};
    if (expired()) return false;
    const matching = [...document.querySelectorAll('.notifications-center.visible .notification-list-item')].filter(
      row => row.querySelector('.notification-list-item-message')?.textContent?.trim() === ${JSON.stringify(prompt)}
    );
    if (matching.length !== 1) return false;
    const action = [...matching[0].querySelectorAll('.notification-list-item-buttons-container .monaco-button')].find(
      button => button.textContent?.trim() === 'Open Installer'
    );
    if (!action || expired()) return false;
    action.click();
    return true;
  })()`;
  dispatch.beforeDispatch();
  const socket = new WebSocket(endpoint);
  const { signal } = dispatch;
  try {
    return await new Promise<boolean>((resolve, reject) => {
      const closed = () => reject(new Error('The isolated VS Code workbench connection closed during offer acceptance'));
      socket.addEventListener('error', closed, { once: true, signal });
      socket.addEventListener('close', closed, { once: true, signal });
      socket.addEventListener('open', () => {
        try {
          dispatch.beforeDispatch();
          socket.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression, returnByValue: true } }));
        } catch (error) { reject(error); }
      }, { once: true, signal });
      socket.addEventListener('message', event => {
        try {
          const reply = JSON.parse(String(event.data));
          if (reply.id !== 1) return;
          if (reply.error || reply.result?.exceptionDetails) throw new Error('The VS Code workbench could not inspect its notification list');
          resolve(reply.result?.result?.value === true);
        } catch (error) { reject(error); }
      }, { signal });
      if (signal.aborted) reject(signal.reason);
      else signal.addEventListener('abort', () => reject(signal.reason), { once: true });
    });
  } finally {
    socket.close();
  }
}
