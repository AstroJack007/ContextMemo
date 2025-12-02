import { useState, useEffect, useCallback } from 'react';

function App() {
  let [notes, setNotes] = useState([]);
  let [filteredNotes, setFilteredNotes] = useState([]);
  let [searchQuery, setSearchQuery] = useState('');
  let [currentUrl, setCurrentUrl] = useState('');
  let [viewMode, setViewMode] = useState('current');
  let [loading, setLoading] = useState(true);

  let loadNotes = useCallback(function() {
    chrome.storage.local.get('notes').then(function(result) {
      let allNotes = result.notes || [];
      setNotes(allNotes);
      
      return chrome.runtime.sendMessage({ type: 'GET_CURRENT_TAB_URL' });
    }).then(function(response) {
      setCurrentUrl(response.url || '');
      setLoading(false);
    }).catch(function(error) {
      console.error('Error loading notes:', error);
      setLoading(false);
    });
  }, []);

  useEffect(function() {
    loadNotes();

    function handleStorageChange(changes, areaName) {
      if (areaName === 'local' && changes.notes) {
        setNotes(changes.notes.newValue || []);
      }
    }

    chrome.storage.onChanged.addListener(handleStorageChange);
    return function() {
      chrome.storage.onChanged.removeListener(handleStorageChange);
    };
  }, [loadNotes]);

  useEffect(function() {
    let filtered = notes.slice();

    if (viewMode === 'current' && currentUrl) {
      filtered = filtered.filter(function(note) {
        return note.url === currentUrl;
      });
    }

    if (searchQuery.trim()) {
      let query = searchQuery.toLowerCase();
      filtered = filtered.filter(function(note) {
        return note.content.toLowerCase().indexOf(query) !== -1 ||
          note.selectedText.toLowerCase().indexOf(query) !== -1 ||
          note.url.toLowerCase().indexOf(query) !== -1;
      });
    }

    filtered.sort(function(a, b) {
      return b.createdAt - a.createdAt;
    });

    setFilteredNotes(filtered);
  }, [notes, searchQuery, viewMode, currentUrl]);

  function deleteNote(noteId, noteUrl) {
    setNotes(function(prev) {
      return prev.filter(function(n) {
        return n.id !== noteId;
      });
    });

    chrome.storage.local.get('notes').then(function(result) {
      let updatedNotes = (result.notes || []).filter(function(n) {
        return n.id !== noteId;
      });
      return chrome.storage.local.set({ notes: updatedNotes });
    }).then(function() {
      return chrome.runtime.sendMessage({
        type: 'DELETE_NOTE_FROM_POPUP',
        noteId: noteId,
        url: noteUrl
      });
    }).catch(function(error) {
      console.error('Error deleting note:', error);
      loadNotes();
    });
  }

  function exportNotes(format) {
    let notesToExport = viewMode === 'current' ? filteredNotes : notes;

    if (notesToExport.length === 0) {
      alert('No notes to export');
      return;
    }

    if (format === 'json') {
      let jsonData = JSON.stringify(notesToExport, null, 2);
      downloadFile(jsonData, 'contextmemo-notes.json', 'application/json');
    } else if (format === 'markdown') {
      let markdownData = generateMarkdown(notesToExport);
      downloadFile(markdownData, 'contextmemo-notes.md', 'text/markdown');
    }
  }

  function generateMarkdown(notesToExport) {
    let grouped = {};
    
    notesToExport.forEach(function(note) {
      let domain = '';
      try {
        domain = new URL(note.url).hostname;
      } catch (e) {
        domain = 'unknown';
      }
      if (!grouped[domain]) {
        grouped[domain] = [];
      }
      grouped[domain].push(note);
    });

    let md = '# ContextMemo Notes\n\n';
    md += 'Exported on ' + new Date().toLocaleString() + '\n\n';
    
    Object.keys(grouped).forEach(function(domain) {
      md += '## ' + domain + '\n\n';
      
      grouped[domain].forEach(function(note) {
        md += '### ' + new Date(note.createdAt).toLocaleString() + '\n\n';
        md += '**Highlighted Text:**\n> ' + note.selectedText + '\n\n';
        md += '**Note:**\n' + note.content + '\n\n';
        md += '**URL:** [' + note.url + '](' + note.url + ')\n\n';
        md += '---\n\n';
      });
    });

    return md;
  }

  function downloadFile(content, filename, mimeType) {
    let blob = new Blob([content], { type: mimeType });
    let url = URL.createObjectURL(blob);
    let link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.click();
    URL.revokeObjectURL(url);
  }

  function formatDate(timestamp) {
    return new Date(timestamp).toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  }

  function truncateText(text, maxLength) {
    maxLength = maxLength || 100;
    if (text.length <= maxLength) return text;
    return text.substring(0, maxLength) + '...';
  }

  function getDomain(url) {
    try {
      return new URL(url).hostname;
    } catch (e) {
      return url;
    }
  }

  if (loading) {
    return (
      <div style={{ width: '380px', height: '500px', background: '#f8fafc', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <div style={{ textAlign: 'center' }}>
          <div style={{ width: '40px', height: '40px', border: '3px solid #e2e8f0', borderTopColor: '#3b82f6', borderRadius: '50%', animation: 'spin 1s linear infinite', margin: '0 auto' }}></div>
          <p style={{ marginTop: '12px', color: '#64748b', fontSize: '14px' }}>Loading notes...</p>
        </div>
        <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
      </div>
    );
  }

  let currentPageCount = notes.filter(function(n) { return n.url === currentUrl; }).length;

  return (
    <div style={{ width: '380px', height: '500px', background: '#f8fafc', display: 'flex', flexDirection: 'column', fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif" }}>
      <div style={{ background: 'linear-gradient(135deg, #3b82f6 0%, #1d4ed8 100%)', color: 'white', padding: '16px 20px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <div style={{ width: '36px', height: '36px', background: 'rgba(255,255,255,0.2)', borderRadius: '10px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <svg width="20" height="20" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" />
            </svg>
          </div>
          <div>
            <h1 style={{ fontSize: '18px', fontWeight: '700', margin: 0 }}>ContextMemo</h1>
            <p style={{ fontSize: '12px', opacity: 0.85, margin: '2px 0 0 0' }}>
              {notes.length} {notes.length === 1 ? 'note' : 'notes'} saved
            </p>
          </div>
        </div>
      </div>

      <div style={{ padding: '12px 16px', background: 'white', borderBottom: '1px solid #e2e8f0' }}>
        <div style={{ position: 'relative' }}>
          <svg style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', width: '16px', height: '16px', color: '#94a3b8' }} fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
          </svg>
          <input
            type="text"
            placeholder="Search notes..."
            value={searchQuery}
            onChange={function(e) { setSearchQuery(e.target.value); }}
            style={{ width: '100%', padding: '10px 12px 10px 40px', border: '1px solid #e2e8f0', borderRadius: '8px', fontSize: '14px', outline: 'none', boxSizing: 'border-box' }}
          />
        </div>

        <div style={{ display: 'flex', gap: '8px', marginTop: '12px' }}>
          <button
            onClick={function() { setViewMode('current'); }}
            style={{
              flex: 1,
              padding: '10px 12px',
              borderRadius: '8px',
              fontSize: '13px',
              fontWeight: '600',
              border: 'none',
              cursor: 'pointer',
              transition: 'all 0.2s',
              background: viewMode === 'current' ? '#3b82f6' : '#f1f5f9',
              color: viewMode === 'current' ? 'white' : '#475569'
            }}
          >
            This Page ({currentPageCount})
          </button>
          <button
            onClick={function() { setViewMode('all'); }}
            style={{
              flex: 1,
              padding: '10px 12px',
              borderRadius: '8px',
              fontSize: '13px',
              fontWeight: '600',
              border: 'none',
              cursor: 'pointer',
              transition: 'all 0.2s',
              background: viewMode === 'all' ? '#3b82f6' : '#f1f5f9',
              color: viewMode === 'all' ? 'white' : '#475569'
            }}
          >
            All Notes ({notes.length})
          </button>
        </div>
      </div>

      <div style={{ flex: 1, overflowY: 'auto', padding: '12px 16px' }}>
        {filteredNotes.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '40px 20px', color: '#64748b' }}>
            <div style={{ width: '64px', height: '64px', background: '#f1f5f9', borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 16px' }}>
              <svg width="28" height="28" fill="none" stroke="#94a3b8" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
              </svg>
            </div>
            <p style={{ fontWeight: '600', color: '#334155', marginBottom: '6px' }}>No notes found</p>
            <p style={{ fontSize: '13px', lineHeight: 1.5 }}>
              {viewMode === 'current' 
                ? 'Select text and right-click to add a note'
                : 'Your saved notes will appear here'}
            </p>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            {filteredNotes.map(function(note) {
              return (
                <div
                  key={note.id}
                  style={{
                    background: 'white',
                    borderRadius: '12px',
                    padding: '14px',
                    boxShadow: '0 1px 3px rgba(0,0,0,0.08)',
                    border: '1px solid #e2e8f0'
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '10px' }}>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <p style={{ fontSize: '14px', color: '#1e293b', fontWeight: '500', margin: '0 0 10px 0', lineHeight: 1.5 }}>
                        {truncateText(note.content, 100)}
                      </p>
                      <div style={{ background: '#fefce8', padding: '10px 12px', borderRadius: '8px', borderLeft: '3px solid #facc15', marginBottom: '10px' }}>
                        <p style={{ fontSize: '12px', color: '#713f12', fontStyle: 'italic', margin: 0, lineHeight: 1.5 }}>
                          "{truncateText(note.selectedText, 80)}"
                        </p>
                      </div>
                      {viewMode === 'all' && (
                        <a 
                          href={note.url} 
                          target="_blank" 
                          rel="noopener noreferrer"
                          style={{ fontSize: '11px', color: '#3b82f6', textDecoration: 'none', display: 'block', marginBottom: '6px' }}
                        >
                          {getDomain(note.url)}
                        </a>
                      )}
                      <p style={{ fontSize: '11px', color: '#94a3b8', margin: 0 }}>
                        {formatDate(note.createdAt)}
                      </p>
                    </div>
                    <button
                      onClick={function() { deleteNote(note.id, note.url); }}
                      style={{
                        padding: '8px',
                        background: 'transparent',
                        border: 'none',
                        cursor: 'pointer',
                        borderRadius: '6px',
                        color: '#94a3b8',
                        flexShrink: 0
                      }}
                      title="Delete note"
                    >
                      <svg width="16" height="16" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                      </svg>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {notes.length > 0 && (
        <div style={{ padding: '12px 16px', background: 'white', borderTop: '1px solid #e2e8f0' }}>
          <p style={{ fontSize: '11px', color: '#94a3b8', textAlign: 'center', marginBottom: '8px' }}>Export notes</p>
          <div style={{ display: 'flex', gap: '8px' }}>
            <button
              onClick={function() { exportNotes('json'); }}
              style={{
                flex: 1,
                padding: '10px',
                fontSize: '13px',
                fontWeight: '500',
                color: '#475569',
                background: '#f1f5f9',
                border: 'none',
                borderRadius: '8px',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '6px'
              }}
            >
              <svg width="14" height="14" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
              </svg>
              JSON
            </button>
            <button
              onClick={function() { exportNotes('markdown'); }}
              style={{
                flex: 1,
                padding: '10px',
                fontSize: '13px',
                fontWeight: '500',
                color: '#475569',
                background: '#f1f5f9',
                border: 'none',
                borderRadius: '8px',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '6px'
              }}
            >
              <svg width="14" height="14" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
              </svg>
              Markdown
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export default App;
