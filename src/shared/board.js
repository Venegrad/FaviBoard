export const storage = chrome.storage.local;
export const HOME = 'home';
export const initialBoard = {
  groups: [{ id: HOME }],
  sites: [
    ['Gmail', 'https://mail.google.com/'],
    ['YouTube', 'https://www.youtube.com/'],
    ['GitHub', 'https://github.com/'],
    ['No AI Blogs', 'https://noaiblogs.com/'],
    ['Spotify', 'https://open.spotify.com/']
  ].map(([title, url]) => ({ id: title, title, url, group: HOME }))
};

// New tabs and the toolbar popup share this lock and always edit a fresh copy.
export const withBoardLock = operation => navigator.locks.request('faviboard', operation);

export function writeBoard(update, destination) {
  return withBoardLock(async () => {
    const { board } = await storage.get({ board: initialBoard });
    if (!update(board)) return null;
    const changes = { board };
    if (destination) changes.lastGroup = destination;
    await storage.set(changes);
    return board;
  });
}
