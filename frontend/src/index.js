import React from 'react';
import ReactDOM from 'react-dom/client';
import './index.css';
import App from './App';
import reportWebVitals from './reportWebVitals';
import { Provider } from "react-redux";
import store from "./store/store";

const preventNumberInputWheelChange = (event) => {
  const target = event.target;
  if (!(target instanceof HTMLInputElement)) return;
  if (target.type !== "number") return;

  event.preventDefault();
};

window.addEventListener("wheel", preventNumberInputWheelChange, {
  passive: false,
  capture: true,
});

const root = ReactDOM.createRoot(document.getElementById('root'));
root.render(
  <React.StrictMode>
    
      <Provider store={store}>
    <App />
    </Provider>
  
  </React.StrictMode>
);

// If you want to start measuring performance in your app, pass a function
// to log results (for example: reportWebVitals(console.log))
// or send to an analytics endpoint. Learn more: https://bit.ly/CRA-vitals
reportWebVitals();

// Production only by default. Set REACT_APP_ENABLE_SW=true to try the offline
// app shell with `npm start` (clear it from DevTools › Application when done).
if ((process.env.NODE_ENV === "production" || process.env.REACT_APP_ENABLE_SW === "true") && "serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/service-worker.js").catch((error) => {
      console.error("Offline app shell could not be registered:", error);
    });
  });
}
