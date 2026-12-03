import React from 'react';
import { createRoot } from 'react-dom/client';
import NetflixDiscovery from './App.jsx';

{
  const el = document.getElementById('root');
  try {
    createRoot(el).render(<NetflixDiscovery dataUrl="movies.json" />);
  } catch (err) {
    el.textContent = `Something went wrong starting the app: ${err.message}`;
  }
}
