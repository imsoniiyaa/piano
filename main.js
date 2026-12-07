const { app, BrowserWindow, session, systemPreferences } = require("electron");

function createWindow() {
  const win = new BrowserWindow({
    width: 1200,
    height: 900,
    backgroundColor: "#1b1b1d",
    titleBarStyle: "hiddenInset", // real macOS traffic lights
  });
  win.loadFile("index.html");
}

app.whenReady().then(async () => {
  // macOS asks the user for camera access
  if (process.platform === "darwin")
    await systemPreferences.askForMediaAccess("camera");

  // let the page use the camera
  session.defaultSession.setPermissionRequestHandler(
    (wc, permission, callback) => {
      callback(permission === "media");
    },
  );

  createWindow();
});

app.on("window-all-closed", () => app.quit());
