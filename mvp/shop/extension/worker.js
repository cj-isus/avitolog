// A toolbar click grants activeTab only for the selected tab. Reading an
// individual listing requires a second, explicit action inside the panel.
chrome.action.onClicked.addListener((tab) => {
  if (tab.windowId !== undefined) {
    chrome.sidePanel.open({ windowId: tab.windowId }).catch(() => {
      console.warn("Боковая панель недоступна в этом окне Chrome.");
    });
  }
});
