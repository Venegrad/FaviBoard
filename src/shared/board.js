export const storage = chrome.storage.local;
export const HOME = 'home';
export const initialBoard = {
  groups: [{ id: HOME }],
  sites: [
    ['Gmail', 'https://mail.google.com/'],
    ['YouTube', 'https://www.youtube.com/'],
    ['GitHub', 'https://github.com/'],
    ['Telegram', 'https://web.telegram.org/'],
    ['Spotify', 'https://open.spotify.com/']
  ].map(([title, url]) => ({ id: title, title, url, group: HOME }))
};

// New tabs and the toolbar popup share this lock and always edit a fresh copy.
export function writeBoard(update, destination) {
  return navigator.locks.request('faviboard', async () => {
    const { board } = await storage.get({ board: initialBoard });
    if (!update(board)) return null;
    const changes = { board };
    if (destination) changes.lastGroup = destination;
    await storage.set(changes);
    return board;
  });
}
