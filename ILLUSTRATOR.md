# Adding a script as an action in Adobe Illustrator

To add a script to an action in Adobe Illustrator, copy the `.jsx` file into Illustrator's `Scripts` folder and record it using **Insert Menu Item**. Clicking **File > Scripts** directly while recording will not save the step. [[1]][community-quick-run] [[2]][adobe-guide] [[3]][video-1]

## 1. Install the script in Illustrator's menu

1. Copy your `.jsx` script file.
2. Paste it into Illustrator's Scripts folder. You may need administrator permission. On Windows, the folder is:

   ```text
   C:\Program Files\Adobe\Adobe Illustrator <version>\Presets\<locale>\Scripts
   ```

3. Restart Adobe Illustrator if it is already open, so the script shows up under **File > Scripts**.

For full details on script placement, see Adobe's [Install and run scripts in Illustrator][adobe-guide] guide. [[2]][adobe-guide] [[3]][video-1] [[4]][community-action] [[5]][video-2]

## 2. Add the script to an action

1. Open the Actions panel via **Window > Actions**.
2. Click the **Create New Set** button, name your set (for example, `Scripts`), and click **OK**.
3. Click the **Create New Action** button, enter a name, and optionally pick a function key shortcut (such as `F2`) and a button color.
4. Click **Record**.
5. Click the three-line menu icon in the top-right corner of the Actions panel and choose **Insert Menu Item**.
6. With the Insert Menu Item dialog open, either type the script's name into the dialog's search box or click **File > Scripts > [Your Script]**.
7. Verify the script name appears in the dialog, then click **OK**.
8. Click the square **Stop** icon at the bottom of the Actions panel to finish recording.

[[1]][community-quick-run] [[3]][video-1] [[4]][community-action] [[6]][video-3]

## 3. Save your action set

- Select your custom action set, open the Actions panel menu, and choose **Save Actions** so you have a backup copy.
- If you want to turn off the warning prompt when running external `.jsx` scripts, [Adobe][adobe-guide] notes you can run this line via **File > Scripts > Other Script** (save it in its own `.jsx` file first):

  ```javascript
  app.preferences.setBooleanPreference("ShowExternalJSXWarning", false)
  ```

  This turns the warning off for every external script, so only run scripts you trust.

[[1]][community-quick-run] [[2]][adobe-guide] [[7]][community-add]

## Sources

1. [Adobe Community: How can I quickly run a third-party script?][community-quick-run]
2. [Adobe Help: Install and run scripts in Illustrator][adobe-guide]
3. [YouTube video (xTvid1hJxos)][video-1]
4. [Adobe Community: Run script from action][community-action]
5. [YouTube video (yVg70k1U8qE)][video-2]
6. [YouTube video (ld1TJzXgPjU)][video-3]
7. [Adobe Community: How to add script to an action][community-add]

[community-quick-run]: https://community.adobe.com/questions-652/how-can-i-quickly-run-a-third-party-script-like-with-a-scripts-panel-keyboard-shortcut-or-action-815448
[adobe-guide]: https://helpx.adobe.com/illustrator/desktop/automate-visualize-data/automate-actions/install-and-run-scripts.html
[video-1]: https://www.youtube.com/watch?v=xTvid1hJxos
[community-action]: https://community.adobe.com/questions-652/run-script-from-action-785062
[video-2]: https://www.youtube.com/watch?v=yVg70k1U8qE
[video-3]: https://www.youtube.com/watch?v=ld1TJzXgPjU&vl=en-US
[community-add]: https://community.adobe.com/questions-652/how-to-add-script-to-an-action-1549773
