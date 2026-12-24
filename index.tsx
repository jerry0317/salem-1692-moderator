import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import Gallery from './ui/Gallery';

// Dev gallery of the design system: open the app with ?gallery
const showGallery = new URLSearchParams(window.location.search).has('gallery');

const rootElement = document.getElementById('root');
if (!rootElement) {
  throw new Error("Could not find root element to mount to");
}

const root = ReactDOM.createRoot(rootElement);
root.render(
  <React.StrictMode>
    {showGallery ? <Gallery /> : <App />}
  </React.StrictMode>
);