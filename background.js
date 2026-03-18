// background.js - Chrome Extension Service Worker

// When the user clicks the extension icon in their toolbar, immediately pop open the PrivacyCam app in a high-priority tab
chrome.action.onClicked.addListener(() => {
    chrome.tabs.create({ 
        url: chrome.runtime.getURL("index.html"),
        active: true
    });
});
