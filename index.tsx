
/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
*/

import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App.tsx';

console.log("Tactical Slingshot: Initializing entry point...");

const rootElement = document.getElementById('root');
if (!rootElement) {
  console.error("Tactical Slingshot: Fatal - Root element not found.");
  throw new Error("Could not find root element to mount to");
}

try {
  const root = ReactDOM.createRoot(rootElement);
  root.render(
    <React.StrictMode>
      <App />
    </React.StrictMode>
  );
  console.log("Tactical Slingshot: Root mounted successfully.");
} catch (err) {
  console.error("Tactical Slingshot: Fatal mounting error:", err);
  rootElement.innerHTML = `
    <div style="height: 100vh; display: flex; align-items: center; justify-center; color: white; background: #0a0a0a; font-family: sans-serif; padding: 20px; text-align: center;">
      <div>
        <h1>Critical Launch Error</h1>
        <p>The tactical engine failed to initialize. Please check console for logs.</p>
        <button onclick="window.location.reload()" style="padding: 10px 20px; background: #42a5f5; border: none; border-radius: 8px; color: black; font-weight: bold; cursor: pointer;">Retry System Boot</button>
      </div>
    </div>
  `;
}
