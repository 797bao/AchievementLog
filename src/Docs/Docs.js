import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import './Docs.css';
import useDocsFirebase from './hooks/useDocsFirebase';
import useLogFirebase from './hooks/useLogFirebase';
import DocsSidebar from './DocsSidebar';
import DocEditor from './DocEditor';
import DocToc from './DocToc';
import { LogRail, LogDayPage, todayKey } from './LogView';
import { uploadDocImage } from './helpers/imageUpload';
import { uploadDocVideo } from './helpers/videoUpload';

/* ─── Outer shell ─── */
export default function Docs({ isOwner, onExit }) {
  if (!isOwner) {
    return (
      <div className="docs">
        <div className="docs-loading">This area is private.</div>
      </div>
    );
  }
  return <DocsInner isOwner={isOwner} onExit={onExit} />;
}

/* ─── Inner component (renders once auth is resolved) ─── */
// localStorage keys for the resizable rails (per-device UI prefs).
const LS_LIST_W = 'docs.listW';
const LS_TOC_W = 'docs.tocW';
const DEFAULT_LIST_W = 240;
const DEFAULT_TOC_W = 200;
const MIN_LIST_W = 180; const MAX_LIST_W = 420;
const MIN_TOC_W = 140;  const MAX_TOC_W = 360;

function readStoredW(key, fallback, min, max) {
  try {
    const v = parseInt(window.localStorage.getItem(key) || '', 10);
    if (Number.isFinite(v)) return Math.max(min, Math.min(max, v));
  } catch (e) { /* ignore */ }
  return fallback;
}

function DocsInner({ isOwner, onExit }) {
  const { docs, docsOrder, isLoading, createDoc, saveDoc, deleteDoc, reorderDocs } = useDocsFirebase(isOwner);
  const { entries: logEntries, saveDay: saveLogDay } = useLogFirebase(isOwner);
  const [activeDocId, setActiveDocId] = useState(null);
  // Structured Log view: null = normal docs, a 'YYYY-MM-DD' string = that
  // day's template page (the month/day rail stays visible alongside it).
  // Deep link: opening .../docs#log lands on TODAY's page — the date is
  // computed at load time, so a bookmarked link always follows the calendar.
  const [logView, setLogView] = useState(
    () => (window.location.hash.toLowerCase() === '#log' ? todayKey() : null)
  );

  // Deep link #recaps (the phone's Quest button, 2026-12-05): open the doc titled
  // "Recaps" scrolled to the bottom - the newest recap. Read once at load.
  const wantRecaps = useRef(window.location.hash.toLowerCase() === '#recaps');
  const scrollRecapsToEnd = useRef(false);
  const mainRef = useRef(null);
  const recapsId = Object.keys(docs || {}).find((id) => (docs[id].title || '').trim().toLowerCase() === 'recaps') || null;

  // Keep the hash in sync so the address bar is always bookmarkable:
  // any log page shows #log, the Recaps doc shows #recaps, anything else clears it.
  // replaceState avoids polluting browser history with every day switch (and
  // doesn't fire hashchange, so it can't loop with the listener below).
  useEffect(() => {
    const { pathname, search, hash } = window.location;
    const want = logView ? '#log' : (activeDocId && activeDocId === recapsId ? '#recaps' : '');
    if (isLoading) return;                       // don't drop #recaps before the docs arrive
    if (hash !== want) {
      window.history.replaceState(null, '', pathname + search + want);
    }
  }, [logView, activeDocId, recapsId, isLoading]);

  // Typing #log into the address bar of an ALREADY-OPEN tab doesn't reload
  // the page — it only fires hashchange. Catch it and jump to today.
  useEffect(() => {
    const onHash = () => {
      if (window.location.hash.toLowerCase() === '#log') {
        setLogView(todayKey());
      }
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);
  const [saveState, setSaveState] = useState('idle'); // idle | saving | saved

  // Resizable rail widths.
  const [listW, setListW] = useState(() => readStoredW(LS_LIST_W, DEFAULT_LIST_W, MIN_LIST_W, MAX_LIST_W));
  const [tocW, setTocW]   = useState(() => readStoredW(LS_TOC_W,  DEFAULT_TOC_W,  MIN_TOC_W,  MAX_TOC_W));
  useEffect(() => { try { window.localStorage.setItem(LS_LIST_W, String(listW)); } catch (e) {} }, [listW]);
  useEffect(() => { try { window.localStorage.setItem(LS_TOC_W,  String(tocW));  } catch (e) {} }, [tocW]);

  // Mobile drawer state — sidebar slides off-canvas on small screens.
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const closeSidebar = useCallback(() => setSidebarOpen(false), []);
  // Same pattern for the Log's month/day rail on mobile.
  const [railOpen, setRailOpen] = useState(false);
  const closeRail = useCallback(() => setRailOpen(false), []);

  // Auto-select the most recently updated doc once loaded (if any). If none
  // exist, leave it null — the editor area shows an empty state.
  useEffect(() => {
    if (isLoading) return;
    if (wantRecaps.current && recapsId && !logView) {          // #recaps deep link wins once
      wantRecaps.current = false;
      scrollRecapsToEnd.current = true;
      setActiveDocId(recapsId);
      return;
    }
    if (activeDocId && docs[activeDocId]) return;
    const ids = Object.keys(docs || {});
    if (ids.length === 0) return;
    const sorted = ids.sort((a, b) => (docs[b].updatedAt || 0) - (docs[a].updatedAt || 0));
    setActiveDocId(sorted[0]);
  }, [isLoading, docs, activeDocId, recapsId, logView]);

  // #recaps: keep the page pinned to the bottom (the newest recap) while the doc
  // renders and its images load - until the user scrolls or touches, or 4 s pass.
  useEffect(() => {
    const main = mainRef.current;
    if (!scrollRecapsToEnd.current || !main || !activeDocId || activeDocId !== recapsId) return undefined;
    let done = false;
    const pin = () => { if (!done) main.scrollTop = main.scrollHeight; };
    const ro = new ResizeObserver(pin);
    ro.observe(main);
    Array.from(main.children).forEach((c) => ro.observe(c));
    const finish = () => {
      if (done) return;
      done = true;
      scrollRecapsToEnd.current = false;
      ro.disconnect();
      main.removeEventListener('wheel', finish);
      main.removeEventListener('touchstart', finish);
    };
    main.addEventListener('wheel', finish, { passive: true });
    main.addEventListener('touchstart', finish, { passive: true });
    pin();
    const t = setTimeout(finish, 4000);
    return () => { clearTimeout(t); finish(); };
  }, [activeDocId, recapsId]);

  const activeDoc = activeDocId ? docs[activeDocId] : null;

  // Title + content edit handlers — both go through saveDoc which debounces.
  const handleTitleChange = useCallback((newTitle) => {
    if (!activeDocId) return;
    setSaveState('saving');
    saveDoc(activeDocId, { title: newTitle });
    // The actual write is debounced; reflect the "saved" indicator a beat later.
    setTimeout(() => setSaveState('saved'), 800);
  }, [activeDocId, saveDoc]);

  const handleContentChange = useCallback((newContent) => {
    if (!activeDocId) return;
    setSaveState('saving');
    saveDoc(activeDocId, { content: newContent });
    setTimeout(() => setSaveState('saved'), 800);
  }, [activeDocId, saveDoc]);

  // Select-a-doc helper that also closes the mobile drawer so the editor
  // becomes visible immediately after picking on a phone.
  const selectDoc = useCallback((id) => {
    setActiveDocId(id);
    setLogView(null);
    closeSidebar();
  }, [closeSidebar]);

  // Clicking Log lands straight on today's page.
  const openLog = useCallback(() => {
    setLogView(todayKey());
    closeSidebar();
  }, [closeSidebar]);

  const handleLogChange = useCallback((dateKey, patch) => {
    setSaveState('saving');
    saveLogDay(dateKey, patch);
    setTimeout(() => setSaveState('saved'), 800);
  }, [saveLogDay]);

  const handleNew = useCallback(() => {
    const id = createDoc();
    if (id) selectDoc(id);
  }, [createDoc, selectDoc]);

  const handleDelete = useCallback((docId) => {
    deleteDoc(docId);
    if (docId === activeDocId) setActiveDocId(null);
  }, [deleteDoc, activeDocId]);

  // Image upload — reuses the same Firebase Storage helper the planner uses,
  // so we don't have to set up a second pipeline.
  const handleImageUpload = useCallback(async (file) => {
    const { url } = await uploadDocImage(file);
    return url;
  }, []);

  const handleVideoUpload = useCallback(async (file) => {
    const { url } = await uploadDocVideo(file);
    return url;
  }, []);

  // Stable content reference — passed to the editor only when activeDocId
  // changes so the editor doesn't re-run setContent on every keystroke.
  const editorContent = useMemo(
    () => (activeDoc ? activeDoc.content : null),
    [activeDocId]   // intentionally tied to id only — DocEditor handles content updates internally
  );

  if (isLoading) {
    return (
      <div className="docs">
        <div className="docs-loading">Loading docs&hellip;</div>
      </div>
    );
  }

  return (
    <div className="docs">
      {/* Doc-picker button — only visible on mobile via CSS media query.
          Sits bottom-right, in the bottom row with the main-app menu button
          (bottom-left); the list opens as a bottom sheet. Labeled "Docs" so
          users know this opens the doc list, not the section switcher. */}
      <button
        className="docs-hamburger"
        aria-label="Toggle doc list"
        onClick={() => setSidebarOpen((v) => !v)}
      >
        <span className="docs-hamburger-lines">
          <span /><span /><span />
        </span>
        <span>Docs</span>
      </button>
      {/* Backdrop that closes the drawer on tap — only rendered when open. */}
      <div
        className={`docs-sidebar-overlay${sidebarOpen ? ' open' : ''}`}
        onClick={closeSidebar}
      />

      <DocsSidebar
        docs={docs}
        docsOrder={docsOrder}
        activeDocId={logView ? null : activeDocId}
        onSelect={selectDoc}
        onNew={handleNew}
        onDelete={handleDelete}
        onReorder={reorderDocs}
        onExit={onExit}
        width={listW}
        onResize={setListW}
        minWidth={MIN_LIST_W}
        maxWidth={MAX_LIST_W}
        sidebarOpen={sidebarOpen}
        logActive={logView !== null}
        onOpenLog={openLog}
      />

      {/* TOC sits between the sidebar and main editor on the LEFT.
          In Log mode, the month/day rail takes its place. */}
      {logView && (
        <>
          {/* Mobile-only toggle for the rail — sits next to the main-app
              menu button in the bottom row. Hidden on desktop via CSS. */}
          <button
            className="log-rail-toggle"
            aria-label="Toggle log calendar"
            onClick={() => setRailOpen((v) => !v)}
          >
            &#x1F4C6;
          </button>
          <div
            className={`log-rail-overlay${railOpen ? ' open' : ''}`}
            onClick={closeRail}
          />
          <LogRail
            entries={logEntries}
            selectedDay={logView}
            onSelectDay={(d) => { setLogView(d); closeRail(); }}
            open={railOpen}
          />
        </>
      )}
      {!logView && activeDoc && (
        <DocToc
          content={activeDoc.content}
          width={tocW}
          onResize={setTocW}
          minWidth={MIN_TOC_W}
          maxWidth={MAX_TOC_W}
        />
      )}

      <main className="docs-main" ref={mainRef}>
        {logView && (
          <>
            <div className="docs-doc-header log-day-header">
              <div className={`docs-save-indicator docs-save-${saveState}`}>
                {saveState === 'saving' ? 'Saving…' : saveState === 'saved' ? 'Saved' : ''}
              </div>
            </div>
            <LogDayPage
              dateKey={logView}
              entry={logEntries[logView]}
              onChange={handleLogChange}
            />
          </>
        )}

        {!logView && !activeDoc && (
          <div className="docs-empty-state">
            <div className="docs-empty-title">No doc selected</div>
            <div className="docs-empty-sub">
              Pick one from the sidebar, or
              <button className="docs-empty-link" onClick={handleNew}>start a new one</button>.
            </div>
          </div>
        )}

        {!logView && activeDoc && (
          <>
            <div className="docs-doc-header">
              <input
                className="docs-title-input"
                type="text"
                value={activeDoc.title || ''}
                placeholder="Untitled"
                onChange={(e) => handleTitleChange(e.target.value)}
                spellCheck={false}
              />
              <div className={`docs-save-indicator docs-save-${saveState}`}>
                {saveState === 'saving' ? 'Saving…' : saveState === 'saved' ? 'Saved' : ''}
              </div>
            </div>

            <DocEditor
              key={activeDocId}
              content={editorContent}
              onChange={handleContentChange}
              onImageUpload={handleImageUpload}
              onVideoUpload={handleVideoUpload}
            />
          </>
        )}
      </main>
    </div>
  );
}
