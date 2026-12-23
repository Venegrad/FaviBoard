// The toolbar menu and the primary click both open the same destination picker.
const addPage = 'add-current-page';

async function updateMenu() {
  const { actionTitle } = await chrome.storage.local.get('actionTitle');
  const title = actionTitle || chrome.i18n.getMessage('addCurrentPage');
  chrome.action.setTitle({ title });
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({
      id: addPage,
      contexts: ['action'],
      title: title + '…'
    });
  });
}

chrome.runtime.onInstalled.addListener(updateMenu);
chrome.runtime.onStartup.addListener(updateMenu);
chrome.storage.local.onChanged.addListener(changes => {
  if (changes.actionTitle) updateMenu();
});

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId !== addPage || !tab) return;
  chrome.action.openPopup({ windowId: tab.windowId });
});
