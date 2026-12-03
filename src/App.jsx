import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createGraph, destroyGraph, setNodes, highlight, fit } from './graph.js';

const VIEWS = [
  { id: 'genre', label: 'Genre' },
  { id: 'decade', label: 'Decade' },
  { id: 'country', label: 'Country' },
  { id: 'reach', label: 'Reach' },
];
const HINTS = {
  genre: 'Click a genre to open its sub-genres.',
  decade: 'Each node is a release decade.',
  country: 'The 18 biggest production countries. Co-productions count for each.',
  reach: 'How widely seen, by IMDb votes. Deep cuts are under 1,000 votes.',
};
const REACH_ORDER = ['Blockbuster', 'Well known', 'Niche', 'Deep cut', 'Unrated'];
const QUICK = [
  { id: 'top', label: 'IMDb 7.5+', test: (m) => m.s >= 7.5 },
  { id: 'gems', label: 'Hidden gems', test: (m) => m.s >= 7 && m.v >= 200 && m.v < 10000 },
  { id: 'new', label: '2020 and later', test: (m) => m.y >= 2020 },
  { id: 'short', label: 'Under 90 min', test: (m) => m.rt && m.rt < 90 },
];
const SORTS = [
  { id: 'popular', label: 'Popular', cmp: (a, b) => (b.v || 0) - (a.v || 0) },
  { id: 'rating', label: 'Top rated', cmp: (a, b) => b.w - a.w },
  { id: 'year', label: 'Newest', cmp: (a, b) => b.y - a.y || (b.v || 0) - (a.v || 0) },
  { id: 'title', label: 'A–Z', cmp: (a, b) => a.t.localeCompare(b.t, 'en', { sensitivity: 'base' }) },
];
const PAGE = 60;
const fmt = (n) => n.toLocaleString('en-US');
const votes = (v) => (v == null ? 'no votes' : v >= 1e6 ? `${(v / 1e6).toFixed(1)}M votes` : v >= 1000 ? `${Math.round(v / 1000)}k votes` : `${v} votes`);
const letterOf = (t) => { const c = t.normalize('NFD')[0].toUpperCase(); return c >= 'A' && c <= 'Z' ? c : '#'; };

function prepare(raw) {
  const rated = raw.filter((m) => m.s != null);
  const C = rated.reduce((a, m) => a + m.s, 0) / rated.length;
  return raw.map((m) => {
    const v = m.v || 0;
    return {
      ...m,
      dec: `${Math.floor(m.y / 10) * 10}s`,
      // Bayesian score so a 9.1 from 12 votes does not outrank a 8.8 from 500k
      w: m.s == null ? -1 : (v / (v + 1500)) * m.s + (1500 / (v + 1500)) * C,
      hay: `${m.t} ${m.dir.join(' ')} ${m.cast.join(' ')}`.toLowerCase(),
      L: letterOf(m.t),
    };
  });
}

function keysFor(m, view, top) {
  if (view === 'genre') return m.g;
  if (view === 'decade') return [m.dec];
  if (view === 'country') return m.c.filter((c) => top.has(c));
  return [m.reach];
}

export default function NetflixDiscovery({ dataUrl = 'movies.json' }) {
  const [movies, setMovies] = useState(null);
  const [loadMsg, setLoadMsg] = useState('Loading the catalog…');
  const [view, setView] = useState('genre');
  const [sel, setSel] = useState(null); // { cat, sub? }
  const [expanded, setExpanded] = useState(null); // genre name
  const [movieId, setMovieId] = useState(null);
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState('popular');
  const [quick, setQuick] = useState([]);
  const [limit, setLimit] = useState(PAGE);
  const [showList, setShowList] = useState(false);
  const [jumpTo, setJumpTo] = useState(null);

  // ---------- data ----------
  useEffect(() => {
    let dead = false;
    (async () => {
      try {
        const res = await fetch(dataUrl);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const reader = res.body.getReader();
        const chunks = []; let got = 0;
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          chunks.push(value); got += value.length;
          if (!dead) setLoadMsg(`Loading the catalog… ${(got / 1e6).toFixed(1)} MB`);
        }
        const text = new TextDecoder().decode(await new Blob(chunks).arrayBuffer());
        if (!dead) setMovies(prepare(JSON.parse(text)));
      } catch (err) {
        if (!dead) setLoadMsg(`Could not load the movie data (${err.message}). Reload the page to try again.`);
      }
    })();
    return () => { dead = true; };
  }, [dataUrl]);

  const byId = useMemo(() => new Map((movies || []).map((m) => [m.id, m])), [movies]);

  const topCountries = useMemo(() => {
    const n = new Map();
    (movies || []).forEach((m) => m.c.forEach((c) => n.set(c, (n.get(c) || 0) + 1)));
    return new Set([...n].sort((a, b) => b[1] - a[1]).slice(0, 18).map(([c]) => c));
  }, [movies]);

  const categories = useMemo(() => {
    if (!movies) return [];
    const n = new Map();
    movies.forEach((m) => keysFor(m, view, topCountries).forEach((k) => n.set(k, (n.get(k) || 0) + 1)));
    let list = [...n].map(([name, count]) => ({ name, count }));
    if (view === 'decade') list.sort((a, b) => a.name.localeCompare(b.name));
    else if (view === 'reach') list.sort((a, b) => REACH_ORDER.indexOf(a.name) - REACH_ORDER.indexOf(b.name));
    else list.sort((a, b) => b.count - a.count);
    return list;
  }, [movies, view, topCountries]);

  const subsOf = useMemo(() => {
    const n = new Map();
    (movies || []).forEach((m) => m.sub.forEach((k) => n.set(k, (n.get(k) || 0) + 1)));
    const out = {};
    for (const [k, count] of n) {
      const [g, name] = k.split('/');
      if (count >= 8) (out[g] = out[g] || []).push({ name, count });
    }
    Object.values(out).forEach((l) => l.sort((a, b) => b.count - a.count).splice(6));
    return out;
  }, [movies]);

  // ---------- graph nodes ----------
  const graphNodes = useMemo(() => {
    if (!movies) return [];
    const label = VIEWS.find((v) => v.id === view).label;
    const max = Math.max(...categories.map((c) => c.count));
    const nodes = [{ id: `root:${view}`, kind: 'root', name: label, count: movies.length, r: 42 }];
    categories.forEach((c) => nodes.push({
      id: `cat:${view}:${c.name}`, kind: 'cat', name: c.name, count: c.count, parent: `root:${view}`,
      r: 12 + 22 * Math.sqrt(c.count / max),
    }));
    if (view === 'genre' && expanded && subsOf[expanded]) {
      const smax = Math.max(...subsOf[expanded].map((x) => x.count));
      subsOf[expanded].forEach((x) => nodes.push({
        id: `sub:${expanded}:${x.name}`, kind: 'sub', name: x.name, count: x.count, genre: expanded,
        parent: `cat:genre:${expanded}`, r: 9 + 13 * Math.sqrt(x.count / smax),
      }));
    }
    return nodes;
  }, [movies, view, categories, expanded, subsOf]);

  const selectedId = sel ? (sel.sub ? `sub:${sel.cat}:${sel.sub}` : `cat:${view}:${sel.cat}`) : null;
  const expandedId = view === 'genre' && expanded ? `cat:genre:${expanded}` : null;

  const pick = (d) => {
    setMovieId(null);
    if (d.kind === 'root') { setSel(null); setExpanded(null); return; }
    if (d.kind === 'sub') {
      const same = sel?.sub === d.name && sel?.cat === d.genre;
      setSel(same ? { cat: d.genre } : { cat: d.genre, sub: d.name });
      if (!same) setShowList(true);
      return;
    }
    const isSel = sel && !sel.sub && sel.cat === d.name;
    if (view === 'genre' && subsOf[d.name]) {
      if (isSel && expanded === d.name) setExpanded(null);
      else { setExpanded(d.name); setSel({ cat: d.name }); }
      return; // stay on the graph so the sub-genres can be seen; bottom bar opens the list
    }
    setSel(isSel ? null : { cat: d.name });
    if (!isSel) setShowList(true);
  };

  // ---------- graph engine wiring ----------
  const wrapRef = useRef(null);
  const svgRef = useRef(null);
  const eng = useRef(null);
  const pickRef = useRef(pick);
  pickRef.current = pick;
  useLayoutEffect(() => {
    if (!movies) return undefined;
    eng.current = createGraph(svgRef.current, wrapRef.current, (d) => pickRef.current(d));
    return () => destroyGraph(eng.current);
  }, [movies]);
  useLayoutEffect(() => { if (eng.current && graphNodes.length) setNodes(eng.current, graphNodes, view); }, [graphNodes, view]);
  useLayoutEffect(() => { if (eng.current) highlight(eng.current, selectedId, expandedId); }, [selectedId, expandedId, graphNodes]);

  // ---------- list ----------
  const scoped = useMemo(() => {
    if (!movies) return [];
    const qs = QUICK.filter((q) => quick.includes(q.id));
    return movies.filter((m) => {
      if (sel) {
        if (sel.sub) { if (!m.sub.includes(`${sel.cat}/${sel.sub}`)) return false; }
        else if (!keysFor(m, view, topCountries).includes(sel.cat)) return false;
      }
      return qs.every((q) => q.test(m));
    });
  }, [movies, sel, view, topCountries, quick]);

  const q = search.trim().toLowerCase();
  const list = useMemo(() => {
    const out = q ? scoped.filter((m) => m.hay.includes(q)) : scoped.slice();
    return out.sort(SORTS.find((s) => s.id === sort).cmp);
  }, [scoped, q, sort]);

  const globalHits = useMemo(() => (q && list.length === 0 && movies ? movies.filter((m) => m.hay.includes(q)).length : 0), [q, list.length, movies]);

  const listRef = useRef(null);
  const moreRef = useRef(null);
  useEffect(() => { setLimit(PAGE); if (listRef.current) listRef.current.scrollTop = 0; }, [sel, view, quick, sort, q]);
  useEffect(() => {
    const el = moreRef.current;
    if (!el || movieId) return undefined;
    const io = new IntersectionObserver((es) => { if (es[0].isIntersecting) setLimit((l) => l + PAGE); }, { root: listRef.current, rootMargin: '400px' });
    io.observe(el);
    return () => io.disconnect();
  }, [list, limit, movieId]);
  useEffect(() => {
    if (!jumpTo || !listRef.current) return;
    const el = listRef.current.querySelector(`[data-id="${jumpTo}"]`);
    if (el) listRef.current.scrollTop = el.offsetTop - 8;
    setJumpTo(null);
  }, [jumpTo, limit]);

  const letters = useMemo(() => {
    const first = new Map();
    list.forEach((m, i) => { if (!first.has(m.L)) first.set(m.L, i); });
    return first;
  }, [list]);
  const jump = (L) => {
    const i = letters.get(L);
    if (i == null) return;
    setLimit((l) => Math.max(l, i + PAGE));
    setJumpTo(list[i].id);
  };

  const stats = useMemo(() => {
    const r = list.filter((m) => m.s != null);
    return { n: list.length, avg: r.length ? r.reduce((a, m) => a + m.s, 0) / r.length : null };
  }, [list]);

  const movie = movieId ? byId.get(movieId) : null;
  const similar = useMemo(() => {
    if (!movie) return [];
    const subs = new Set(movie.sub), gs = new Set(movie.g), cs = new Set(movie.c);
    return movies.filter((m) => m.id !== movie.id && m.s != null)
      .map((m) => ({ m, sc: m.g.filter((g) => gs.has(g)).length * 2 + m.sub.filter((x) => subs.has(x)).length * 3 + (m.dec === movie.dec ? 1 : 0) + (m.c.some((c) => cs.has(c)) ? 1 : 0) }))
      .sort((a, b) => b.sc - a.sc || b.m.w - a.m.w).slice(0, 6).map((x) => x.m);
  }, [movie, movies]);

  // ---------- navigation from detail chips ----------
  const goTo = (v, cat, sub) => {
    setView(v); setExpanded(v === 'genre' ? cat : null);
    setSel({ cat, ...(sub ? { sub } : {}) }); setMovieId(null); setSearch('');
  };
  const changeView = (v) => {
    if (v === view) return;
    setView(v); setSel(null); setExpanded(null); setMovieId(null);
  };
  const toggleQuick = (id) => setQuick((qq) => (qq.includes(id) ? qq.filter((x) => x !== id) : [...qq, id]));
  const openMovie = (id) => { setMovieId(id); if (listRef.current) listRef.current.scrollTop = 0; };

  if (!movies) return <div className="nd-boot"><p>{loadMsg}</p></div>;

  const scopeName = sel ? (sel.sub ? sel.sub : sel.cat) : 'All movies';
  const barLabel = sel ? `See ${fmt(scoped.length)} ${sel.sub || sel.cat} movies` : `Browse all ${fmt(scoped.length)} movies`;

  return (
    <div className={`nd ${showList ? 'show-list' : ''}`}>
      <section className="nd-graph" aria-label="Taxonomy graph">
        <header className="nd-top">
          <div className="nd-brand">
            <h1>Netflix Discovery</h1>
            <p>{fmt(movies.length)} films from the Netflix catalog</p>
          </div>
          <div className="nd-seg" role="tablist" aria-label="Organize by">
            {VIEWS.map((v) => (
              <button key={v.id} role="tab" aria-selected={view === v.id} className={view === v.id ? 'on' : ''} onClick={() => changeView(v.id)}>{v.label}</button>
            ))}
          </div>
        </header>
        <div className="nd-canvas" ref={wrapRef}><svg ref={svgRef} role="presentation" /></div>
        <div className="nd-foot">
          <p>{HINTS[view]} Drag nodes, scroll or pinch to zoom.</p>
          <p className="nd-src">Catalog snapshot, July 2022, via JustWatch. Scores from IMDb.</p>
        </div>
        <button className="nd-reset" onClick={() => eng.current && fit(eng.current, 'always', true)} aria-label="Fit graph to screen">Re-center</button>
        <button className="nd-bar" onClick={() => setShowList(true)}>
          <span>{barLabel}</span>
          <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M7 4l6 6-6 6" fill="none" stroke="currentColor" strokeWidth="2" /></svg>
        </button>
      </section>

      <aside className="nd-side" aria-label="Movies">
        <div className="nd-head">
          <button className="nd-back" onClick={() => setShowList(false)}>
            <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M13 4l-6 6 6 6" fill="none" stroke="currentColor" strokeWidth="2" /></svg>
            Back to graph
          </button>
          <div className="nd-scope">
            <div className="min0">
              {sel?.sub && <button className="nd-crumb" onClick={() => setSel({ cat: sel.cat })}>{sel.cat} ›</button>}
              <h2>{scopeName}</h2>
              <p>{fmt(stats.n)} {stats.n === 1 ? 'movie' : 'movies'}{stats.avg != null && <> with an average IMDb score of {stats.avg.toFixed(1)}</>}</p>
            </div>
            {sel && <button className="nd-clear" onClick={() => { setSel(null); setExpanded(null); setMovieId(null); }} aria-label="Clear selection">Clear</button>}
          </div>
          <div className="nd-search">
            <svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="8.5" cy="8.5" r="5.5" fill="none" stroke="currentColor" strokeWidth="1.8" /><path d="M13 13l4.5 4.5" stroke="currentColor" strokeWidth="1.8" /></svg>
            <input id="nd-search" type="search" placeholder={sel ? `Search in ${scopeName}` : 'Search titles, directors, cast'}
              value={search} onChange={(e) => { setSearch(e.target.value); setMovieId(null); }} />
          </div>
          {!movie && <div className="nd-chips" aria-label="Quick filters">
            {QUICK.map((f) => (
              <button key={f.id} className={quick.includes(f.id) ? 'on' : ''} aria-pressed={quick.includes(f.id)} onClick={() => { toggleQuick(f.id); setMovieId(null); }}>{f.label}</button>
            ))}
          </div>}
          {!movie && (
            <div className="nd-sort" role="radiogroup" aria-label="Sort">
              <span>Sort</span>
              {SORTS.map((s) => (
                <button key={s.id} role="radio" aria-checked={sort === s.id} className={sort === s.id ? 'on' : ''} onClick={() => setSort(s.id)}>{s.label}</button>
              ))}
            </div>
          )}
          {!movie && sort === 'title' && list.length > 30 && (
            <div className="nd-az" aria-label="Jump to letter">
              {'#ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('').map((L) => (
                <button key={L} disabled={!letters.has(L)} onClick={() => jump(L)}>{L}</button>
              ))}
            </div>
          )}
        </div>

        <div className="nd-body" ref={listRef}>
          {movie ? (
            <Detail m={movie} similar={similar} onBack={() => setMovieId(null)} onOpen={openMovie} goTo={goTo}
              onPerson={(p) => { setSel(null); setExpanded(null); setSearch(p); setMovieId(null); }} />
          ) : (
            <>
              {list.length === 0 && (
                <div className="nd-empty">
                  <p>No movies match{q ? ` “${search.trim()}”` : ''}{sel ? ` in ${scopeName}` : ''}{quick.length ? ' with these filters' : ''}.</p>
                  {globalHits > 0 && sel && <button onClick={() => { setSel(null); setExpanded(null); }}>Search all movies ({fmt(globalHits)} matches)</button>}
                  {quick.length > 0 && <button onClick={() => setQuick([])}>Remove quick filters</button>}
                </div>
              )}
              <ol className="nd-list">
                {list.slice(0, limit).map((m) => (
                  <li key={m.id} data-id={m.id}>
                    <button onClick={() => openMovie(m.id)}>
                      <span className="t">{m.t}</span>
                      <span className="sc">{m.s != null ? m.s.toFixed(1) : '–'}</span>
                      <span className="meta">{m.y}{m.rt ? `, ${m.rt} min` : ''}{m.r ? `, ${m.r}` : ''}{m.dir[0] ? `. ${m.dir[0]}` : ''}</span>
                      <span className="vt">{votes(m.v)}</span>
                    </button>
                  </li>
                ))}
              </ol>
              {limit < list.length && (
                <button ref={moreRef} className="nd-more" onClick={() => setLimit((l) => l + PAGE)}>
                  Showing {fmt(limit)} of {fmt(list.length)}. Load more
                </button>
              )}
            </>
          )}
        </div>
      </aside>
    </div>
  );
}

function Detail({ m, similar, onBack, onOpen, goTo, onPerson }) {
  return (
    <article className="nd-detail">
      <button className="nd-backlist" onClick={onBack}>
        <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M13 4l-6 6 6 6" fill="none" stroke="currentColor" strokeWidth="2" /></svg>
        Back to list
      </button>
      <h2>{m.t}</h2>
      <p className="nd-dmeta">{m.y}{m.rt ? `, ${m.rt} min` : ''}{m.r ? `, rated ${m.r}` : ''}</p>
      <div className="nd-score">
        <b>{m.s != null ? m.s.toFixed(1) : '–'}</b>
        <span>IMDb<br />{votes(m.v)}</span>
        <button className="nd-reach" onClick={() => goTo('reach', m.reach)}>{m.reach}</button>
      </div>
      {m.d && <p className="nd-desc">{m.d}</p>}
      <dl className="nd-facts">
        {m.dir.length > 0 && <><dt>Director</dt><dd>{m.dir.map((p) => <button key={p} className="lnk" onClick={() => onPerson(p)}>{p}</button>)}</dd></>}
        {m.cast.length > 0 && <><dt>Cast</dt><dd>{m.cast.map((p) => <button key={p} className="lnk" onClick={() => onPerson(p)}>{p}</button>)}</dd></>}
        {m.g.length > 0 && <><dt>Genres</dt><dd>{m.g.map((g) => <button key={g} className="tag" onClick={() => goTo('genre', g)}>{g}</button>)}</dd></>}
        {m.sub.length > 0 && <><dt>Sub-genres</dt><dd>{m.sub.map((k) => { const [g, s] = k.split('/'); return <button key={k} className="tag sub" onClick={() => goTo('genre', g, s)}>{s}</button>; })}</dd></>}
        {m.c.length > 0 && <><dt>Country</dt><dd>{m.c.map((c) => <button key={c} className="tag" onClick={() => goTo('country', c)}>{c}</button>)}</dd></>}
        <dt>Decade</dt><dd><button className="tag" onClick={() => goTo('decade', m.dec)}>{m.dec}</button></dd>
      </dl>
      <div className="nd-links">
        <a href={`https://www.netflix.com/search?q=${encodeURIComponent(m.t)}`} target="_blank" rel="noopener noreferrer">Find on Netflix</a>
        {m.i && <a href={`https://www.imdb.com/title/${m.i}/`} target="_blank" rel="noopener noreferrer">IMDb page</a>}
      </div>
      {similar.length > 0 && (
        <section className="nd-similar">
          <h3>More like this</h3>
          <ol className="nd-list">
            {similar.map((x) => (
              <li key={x.id}>
                <button onClick={() => onOpen(x.id)}>
                  <span className="t">{x.t}</span>
                  <span className="sc">{x.s.toFixed(1)}</span>
                  <span className="meta">{x.y}. {x.g.slice(0, 2).join(', ')}</span>
                  <span className="vt">{votes(x.v)}</span>
                </button>
              </li>
            ))}
          </ol>
        </section>
      )}
    </article>
  );
}
