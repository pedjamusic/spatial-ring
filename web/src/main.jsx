import React from "react";
import ReactDOM from "react-dom/client";
import "./styles/index.css";
import App from "./App";

ReactDOM.createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);

// Production only: the dev server's files aren't the ones the service worker knows how to save.
if (import.meta.env.PROD && navigator.serviceWorker) {
  navigator.serviceWorker
    .register("/sw.js")
    .catch((error) => console.warn("Couldn't register the service worker:", error));
}
