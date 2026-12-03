# Netflix Discovery

Explore 3,759 Netflix films through an interactive taxonomy graph: genre (with sub-genres),
decade, production country and reach (how widely seen, by IMDb votes).

## Run locally
    npm install
    npm run dev        # builds public/app.js and serves on http://localhost:3000

## Deploy on Railway
Railway detects Node from package.json. railway.json sets the build (`npm run build`),
start (`npm start`) and health check (`/healthz`). The server reads $PORT, which Railway sets.
After the first deploy, open the service's Settings > Networking and click Generate Domain.

## Layout
- src/App.jsx      React component: state, sidebar, filters, detail view
- src/graph.js     D3 engine: one persistent force simulation
- src/styles.css   all styles
- public/          what gets served (index.html, movies.json, built app.js and styles.css)
- server.js        zero-dependency static server with gzip
- data/build_movies.py  how movies.json was built

## Data
Netflix catalog snapshot (July 2022) scraped from JustWatch, published by Victor Soeiro
(github.com/victor-soeiro/scrape-vault). IMDb score and votes, TMDB popularity.
Sub-genres come from genre overlap or plot keywords.
