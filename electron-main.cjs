const { app, BrowserWindow, shell, ipcMain } = require('electron');
const path = require('path');
const http = require('http');
const fs = require('fs');
const { OAuth2Client } = require('google-auth-library');
const isDev = process.env.NODE_ENV === 'development';

let mainWindow;
let secrets = null;
const TOKEN_PATH = path.join(app.getPath('userData'), 'tokens.json');

// Read client_secrets.json from root
function loadSecrets() {
  try {
    const secretsPath = path.join(__dirname, 'client_secrets.json');
    if (fs.existsSync(secretsPath)) {
      const data = JSON.parse(fs.readFileSync(secretsPath, 'utf8'));
      secrets = data.web || data.installed;
    }
  } catch (err) {
    console.error('Failed to load secrets:', err);
  }
}

function saveTokens(tokens) {
  try {
    fs.writeFileSync(TOKEN_PATH, JSON.stringify(tokens));
  } catch (err) {
    console.error('Failed to save tokens:', err);
  }
}

function loadTokens() {
  try {
    if (fs.existsSync(TOKEN_PATH)) {
      return JSON.parse(fs.readFileSync(TOKEN_PATH, 'utf8'));
    }
  } catch (err) {
    console.error('Failed to load tokens:', err);
  }
  return null;
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 800,
    title: "TubeClean - Bulk Video Deletion",
    icon: path.join(__dirname, 'public/favicon.svg'),
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      preload: path.join(__dirname, 'preload.cjs'),
    },
    backgroundColor: '#050505',
  });

  mainWindow.setMenuBarVisibility(false);

  if (isDev) {
    mainWindow.loadURL('http://localhost:5173');
  } else {
    mainWindow.loadFile(path.join(__dirname, 'dist/index.html'));
  }

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://')) {
      shell.openExternal(url);
      return { action: 'deny' };
    }
    return { action: 'allow' };
  });
}

// OAuth Logic
ipcMain.handle('auth:login', async () => {
  if (!secrets) loadSecrets();
  if (!secrets) throw new Error('Client secrets not loaded.');

  return new Promise((resolve, reject) => {
    const oauth2Client = new OAuth2Client(
      secrets.client_id,
      secrets.client_secret,
      'http://localhost:8585'
    );

    const authorizeUrl = oauth2Client.generateAuthUrl({
      access_type: 'offline', // IMPORTANT: Required for refresh token
      scope: [
        'https://www.googleapis.com/auth/youtube.force-ssl',
        'https://www.googleapis.com/auth/youtube.readonly',
        'https://www.googleapis.com/auth/userinfo.profile',
        'https://www.googleapis.com/auth/userinfo.email',
      ],
      prompt: 'consent'
    });

    const server = http.createServer(async (req, res) => {
      try {
        const url = new URL(req.url, 'http://localhost:8585');
        const code = url.searchParams.get('code');

        if (code) {
          res.writeHead(200, { 'Content-Type': 'text/html' });
          res.end(`
            <div style="font-family: sans-serif; text-align: center; padding-top: 50px;">
              <h1 style="color: #10b981;">Authentication Successful!</h1>
              <p>You can close this window now and return to TubeClean.</p>
              <script>window.close();</script>
            </div>
          `);
          
          server.close();
          const { tokens } = await oauth2Client.getToken(code);
          saveTokens(tokens);
          resolve(tokens);
        } else {
          res.writeHead(200, { 'Content-Type': 'text/plain' });
          res.end('Waiting for authorization...');
        }
      } catch (e) {
        res.writeHead(500, { 'Content-Type': 'text/plain' });
        res.end('Authentication failed.');
        server.close();
        reject(e);
      }
    }).listen(8585);

    shell.openExternal(authorizeUrl);
  });
});

ipcMain.handle('auth:check', async () => {
  const tokens = loadTokens();
  if (!tokens) return null;

  if (!secrets) loadSecrets();
  if (!secrets) return null;

  const oauth2Client = new OAuth2Client(
    secrets.client_id,
    secrets.client_secret
  );
  oauth2Client.setCredentials(tokens);

  try {
    // Check if token is expired or needs refresh
    const now = Date.now();
    if (tokens.expiry_date && tokens.expiry_date <= now + 60000) { // 1 min buffer
      console.log('Refreshing token...');
      const { tokens: newTokens } = await oauth2Client.refreshAccessToken();
      const updatedTokens = { ...tokens, ...newTokens };
      saveTokens(updatedTokens);
      return updatedTokens;
    }
    return tokens;
  } catch (err) {
    console.error('Failed to refresh token:', err);
    return null;
  }
});

ipcMain.handle('auth:logout', async () => {
  try {
    if (fs.existsSync(TOKEN_PATH)) {
      fs.unlinkSync(TOKEN_PATH);
    }
    return true;
  } catch (err) {
    console.error('Logout failed:', err);
    return false;
  }
});

app.whenReady().then(() => {
  loadSecrets();
  createWindow();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
