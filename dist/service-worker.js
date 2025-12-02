chrome.runtime.onInstalled.addListener(function() {
  chrome.contextMenus.create({
    id: "addContextMemo",
    title: "Add ContextMemo",
    contexts: ["selection"]
  });
});

chrome.contextMenus.onClicked.addListener(function(info, tab) {
  if (info.menuItemId === "addContextMemo" && tab && tab.id) {
    chrome.tabs.sendMessage(tab.id, {
      type: "OPEN_NOTE_INPUT",
      selectionText: info.selectionText
    }).catch(function(error) {
      console.log("Could not send message to tab:", error);
    });
  }
});

chrome.runtime.onMessage.addListener(function(message, sender, sendResponse) {
  if (message.type === "GET_CURRENT_TAB_URL") {
    chrome.tabs.query({ active: true, currentWindow: true }, function(tabs) {
      let currentTab = tabs[0];
      sendResponse({ url: currentTab ? currentTab.url : "" });
    });
    return true;
  }

  if (message.type === "DELETE_NOTE_FROM_POPUP") {
    chrome.tabs.query({}, function(tabs) {
      for (let i = 0; i < tabs.length; i++) {
        let tab = tabs[i];
        if (tab.id && tab.url === message.url) {
          chrome.tabs.sendMessage(tab.id, {
            type: "REMOVE_HIGHLIGHT",
            noteId: message.noteId
          }).catch(function() {});
        }
      }
    });
    sendResponse({ success: true });
    return true;
  }

  if (message.type === "REFRESH_HIGHLIGHTS") {
    chrome.tabs.query({}, function(tabs) {
      for (let i = 0; i < tabs.length; i++) {
        let tab = tabs[i];
        if (tab.id) {
          chrome.tabs.sendMessage(tab.id, {
            type: "STORAGE_UPDATED"
          }).catch(function() {});
        }
      }
    });
    sendResponse({ success: true });
    return true;
  }

  return false;
});

chrome.storage.onChanged.addListener(function(changes, areaName) {
  if (areaName === "local" && changes.notes) {
    chrome.tabs.query({}, function(tabs) {
      for (let i = 0; i < tabs.length; i++) {
        let tab = tabs[i];
        if (tab.id) {
          chrome.tabs.sendMessage(tab.id, {
            type: "STORAGE_UPDATED",
            notes: changes.notes.newValue
          }).catch(function() {});
        }
      }
    });
  }
});
