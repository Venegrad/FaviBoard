# FaviBoard

FaviBoard is a free speed dial for Chrome. Open a new tab to see your favorite sites and switch between groups like Work, Reading, and Travel.

![FaviBoard in dark mode with five site shortcuts, four groups, and a planet rising over a snowy landscape](docs/images/faviboard.png)

<details>
<summary>Install from GitHub</summary>

1. Select **Code → Download ZIP** and unzip the file.
2. Open `chrome://extensions` and turn on **Developer mode**.
3. Click **Load unpacked**, choose the folder containing `manifest.json`, then open a new tab. Keep the folder in place.

</details>

## Make it yours

- Click **Add site** or use the FaviBoard toolbar icon to save the page you’re viewing.
- Choose **New group**, then drag a shortcut onto the group’s name.
- Pick a language, theme, or wallpaper in **Settings**. Click the pencil beside the active group to give it its own background.
- Open **Bookmarks** to create folders and subfolders in Chrome. Drop a bookmark or folder onto a folder to move it inside, or use the line between rows to change the order. Deleting a folder also deletes its contents after you confirm.

## Move your board to another computer

In **Settings → My links**, choose **Export**. Transfer the JSON file to your other computer, open the same section and choose **Import**. The file contains your groups, shortcuts in order, background choices and uploaded images. Keep it private, as links can include personal information.

On a fresh board, the import replaces the example shortcuts. Otherwise it adds to your existing board, merges groups with matching names and keeps your local background choices. Importing the same file again preserves intentional duplicates without adding more copies. Chrome bookmarks and history are excluded.

## Privacy

FaviBoard stores your shortcuts, settings and uploaded images in your Chrome profile. It works without an account and includes no trackers or analytics.

You can search Chrome’s **Bookmarks** and **History** right from your new tab. Each needs your permission. You can turn either off in **Settings**.

[Privacy policy](PRIVACY.md) · [Permissions](manifest.json) · [Source code](src/) · [How FaviBoard handles bookmarks and history](src/newtab/library.js)

---

Made by [OnWeeks](https://onweeks.com/). Some site icons come from [Simple Icons](https://simpleicons.org/).
