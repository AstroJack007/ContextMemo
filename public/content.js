(function() {
  if (window.contextMemoLoaded) return;
  window.contextMemoLoaded = true;

  let currentSelection = null;
  let currentRange = null;
  let activeHighlights = {};
  let tooltipTimeout = null;
  let isTooltipHovered = false;

  let storage = {
    getAll: function() {
      return chrome.storage.local.get("notes").then(function(result) {
        return result.notes || [];
      });
    },

    save: function(note) {
      return this.getAll().then(function(notes) {
        let existingIndex = notes.findIndex(function(n) { return n.id === note.id; });
        if (existingIndex >= 0) {
          notes[existingIndex] = note;
        } else {
          notes.push(note);
        }
        return chrome.storage.local.set({ notes: notes }).then(function() {
          return note;
        });
      });
    },

    remove: function(noteId) {
      return this.getAll().then(function(notes) {
        let filtered = notes.filter(function(n) {
          return n.id !== noteId;
        });
        return chrome.storage.local.set({ notes: filtered });
      });
    },

    getForCurrentPage: function() {
      let pageUrl = window.location.href;
      return this.getAll().then(function(notes) {
        return notes.filter(function(n) {
          return n.url === pageUrl;
        });
      });
    }
  };

  let domHelper = {
    getXPath: function(element) {
      if (!element) return "";
      if (element.id) return '//*[@id="' + element.id + '"]';
      if (element === document.body) return "/html/body";

      let index = 0;
      let siblings = element.parentNode ? element.parentNode.childNodes : [];
      
      for (let i = 0; i < siblings.length; i++) {
        let sibling = siblings[i];
        if (sibling === element) {
          let parentPath = this.getXPath(element.parentNode);
          let tagName = element.tagName.toLowerCase();
          return parentPath + "/" + tagName + "[" + (index + 1) + "]";
        }
        if (sibling.nodeType === 1 && sibling.tagName === element.tagName) {
          index++;
        }
      }
      return "";
    },

    findByXPath: function(xpath) {
      try {
        let result = document.evaluate(
          xpath,
          document,
          null,
          XPathResult.FIRST_ORDERED_NODE_TYPE,
          null
        );
        return result.singleNodeValue;
      } catch (e) {
        return null;
      }
    },

    getTextNodeIndex: function(container, textNode) {
      let walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT, null, false);
      let index = 0;
      let node;
      while ((node = walker.nextNode())) {
        if (node === textNode) return index;
        index++;
      }
      return -1;
    },

    getTextNodeAtIndex: function(container, index) {
      let walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT, null, false);
      let currentIndex = 0;
      let node;
      while ((node = walker.nextNode())) {
        if (currentIndex === index) return node;
        currentIndex++;
      }
      return null;
    },

    serializeSelection: function(range) {
      let startNode = range.startContainer;
      let endNode = range.endContainer;
      
      let startElement = startNode.nodeType === Node.TEXT_NODE ? startNode.parentElement : startNode;
      let endElement = endNode.nodeType === Node.TEXT_NODE ? endNode.parentElement : endNode;

      let startTextIndex = startNode.nodeType === Node.TEXT_NODE ? this.getTextNodeIndex(startElement, startNode) : 0;
      let endTextIndex = endNode.nodeType === Node.TEXT_NODE ? this.getTextNodeIndex(endElement, endNode) : 0;

      let textBefore = "";
      let textAfter = "";
      
      try {
        let fullText = startNode.textContent || "";
        let startPos = Math.max(0, range.startOffset - 50);
        textBefore = fullText.substring(startPos, range.startOffset);
      } catch (e) {}

      try {
        let endText = endNode.textContent || "";
        textAfter = endText.substring(range.endOffset, range.endOffset + 50);
      } catch (e) {}

      return {
        startXPath: this.getXPath(startElement),
        startOffset: range.startOffset,
        startTextIndex: startTextIndex,
        endXPath: this.getXPath(endElement),
        endOffset: range.endOffset,
        endTextIndex: endTextIndex,
        selectedText: range.toString(),
        contextBefore: textBefore,
        contextAfter: textAfter
      };
    },

    restoreSelection: function(locator) {
      let startElement = this.findByXPath(locator.startXPath);
      let endElement = this.findByXPath(locator.endXPath);

      if (startElement && endElement) {
        let range = this.tryExactMatch(startElement, endElement, locator);
        if (range) return range;
      }

      if (startElement) {
        let range = this.tryDirectMatch(startElement, locator);
        if (range) return range;
      }

      return this.searchInDocument(locator.selectedText, locator.contextBefore, locator.contextAfter);
    },

    tryExactMatch: function(startElement, endElement, locator) {
      try {
        let startTextNode = this.getTextNodeAtIndex(startElement, locator.startTextIndex);
        let endTextNode = this.getTextNodeAtIndex(endElement, locator.endTextIndex);

        if (startTextNode && endTextNode) {
          let range = document.createRange();
          let maxStartOffset = Math.min(locator.startOffset, startTextNode.textContent.length);
          let maxEndOffset = Math.min(locator.endOffset, endTextNode.textContent.length);
          
          range.setStart(startTextNode, maxStartOffset);
          range.setEnd(endTextNode, maxEndOffset);
          
          if (range.toString() === locator.selectedText) {
            return range;
          }
        }
      } catch (e) {}
      return null;
    },

    tryDirectMatch: function(element, locator) {
      try {
        let walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT, null, false);
        let node;
        
        while ((node = walker.nextNode())) {
          let text = node.textContent;
          let position = text.indexOf(locator.selectedText);
          
          if (position !== -1) {
            let range = document.createRange();
            range.setStart(node, position);
            range.setEnd(node, position + locator.selectedText.length);
            return range;
          }
        }
      } catch (e) {}
      return null;
    },

    searchInDocument: function(selectedText, contextBefore, contextAfter) {
      let searchPattern = contextBefore + selectedText + contextAfter;
      let bodyText = document.body.innerText;
      
      let position = bodyText.indexOf(searchPattern);
      if (position === -1) {
        position = bodyText.indexOf(selectedText);
        if (position === -1) return null;
      } else {
        position = position + contextBefore.length;
      }

      let walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, null, false);
      let charCount = 0;
      let node;

      while ((node = walker.nextNode())) {
        let nodeLength = node.textContent.length;
        
        if (charCount + nodeLength > position) {
          let localPosition = node.textContent.indexOf(selectedText);
          
          if (localPosition !== -1) {
            let range = document.createRange();
            range.setStart(node, localPosition);
            range.setEnd(node, localPosition + selectedText.length);
            return range;
          }
        }
        charCount = charCount + nodeLength;
      }

      return null;
    }
  };

  let highlighter = {
    create: function(range, noteId, noteContent) {
      if (activeHighlights[noteId]) {
        this.remove(noteId);
      }

      let marker = document.createElement("contextmemo-highlight");
      marker.setAttribute("data-note-id", noteId);
      marker.style.cssText = "background-color: #ffeb3b !important; border-bottom: 2px solid #ffc107 !important; cursor: pointer !important; position: relative !important; border-radius: 2px !important; display: inline !important;";

      try {
        range.surroundContents(marker);
      } catch (e) {
        let fragment = range.extractContents();
        marker.appendChild(fragment);
        range.insertNode(marker);
      }

      let self = this;
      
      marker.addEventListener("mouseenter", function(event) {
        if (tooltipTimeout) {
          clearTimeout(tooltipTimeout);
          tooltipTimeout = null;
        }
        self.showTooltip(event.target, noteContent, noteId);
      });

      marker.addEventListener("mouseleave", function() {
        tooltipTimeout = setTimeout(function() {
          if (!isTooltipHovered) {
            self.hideTooltip();
          }
        }, 300);
      });

      marker.addEventListener("click", function(event) {
        event.preventDefault();
        event.stopPropagation();
        if (tooltipTimeout) {
          clearTimeout(tooltipTimeout);
          tooltipTimeout = null;
        }
        self.showTooltip(event.target, noteContent, noteId);
      });

      activeHighlights[noteId] = marker;
      return marker;
    },

    showTooltip: function(targetElement, content, noteId) {
      this.hideTooltip();

      let tooltip = document.createElement("contextmemo-tooltip");
      tooltip.id = "contextmemo-tooltip";
      tooltip.setAttribute("data-note-id", noteId);
      
      let shadow = tooltip.attachShadow({ mode: "closed" });
      
      let styles = document.createElement("style");
      styles.textContent = [
        ":host { position: fixed; z-index: 2147483647; }",
        ".tooltip-wrapper { padding: 8px; }",
        ".tooltip { background: #1e293b; color: white; padding: 16px; border-radius: 12px; font-size: 13px; max-width: 300px; box-shadow: 0 10px 40px rgba(0,0,0,0.35); font-family: -apple-system, BlinkMacSystemFont, sans-serif; }",
        ".note-label { font-size: 10px; text-transform: uppercase; letter-spacing: 0.5px; color: #94a3b8; margin-bottom: 6px; font-weight: 600; }",
        ".note-text { line-height: 1.6; word-wrap: break-word; color: #f1f5f9; margin-bottom: 14px; }",
        ".delete-btn { background: #ef4444; color: white; border: none; padding: 10px 0; border-radius: 8px; cursor: pointer; font-size: 13px; font-weight: 600; width: 100%; transition: background 0.2s; display: flex; align-items: center; justify-content: center; gap: 6px; }",
        ".delete-btn:hover { background: #dc2626; }",
        ".delete-btn svg { width: 14px; height: 14px; }"
      ].join(" ");

      let wrapper = document.createElement("div");
      wrapper.className = "tooltip-wrapper";

      let tooltipDiv = document.createElement("div");
      tooltipDiv.className = "tooltip";

      let noteLabel = document.createElement("div");
      noteLabel.className = "note-label";
      noteLabel.textContent = "Your Note";
      tooltipDiv.appendChild(noteLabel);

      let noteText = document.createElement("div");
      noteText.className = "note-text";
      noteText.textContent = content;
      tooltipDiv.appendChild(noteText);

      let deleteButton = document.createElement("button");
      deleteButton.className = "delete-btn";
      deleteButton.innerHTML = '<svg fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"></path></svg> Delete Note';

      let self = this;
      
      deleteButton.addEventListener("mousedown", function(e) {
        e.preventDefault();
        e.stopPropagation();
      });
      
      deleteButton.addEventListener("click", function(e) {
        e.preventDefault();
        e.stopPropagation();
        self.remove(noteId);
        storage.remove(noteId);
        self.hideTooltip();
      });

      tooltipDiv.appendChild(deleteButton);
      wrapper.appendChild(tooltipDiv);
      shadow.appendChild(styles);
      shadow.appendChild(wrapper);
      
      wrapper.addEventListener("mouseenter", function() {
        isTooltipHovered = true;
        if (tooltipTimeout) {
          clearTimeout(tooltipTimeout);
          tooltipTimeout = null;
        }
      });

      wrapper.addEventListener("mouseleave", function() {
        isTooltipHovered = false;
        tooltipTimeout = setTimeout(function() {
          self.hideTooltip();
        }, 200);
      });

      document.body.appendChild(tooltip);

      let rect = targetElement.getBoundingClientRect();
      tooltip.style.position = "fixed";
      tooltip.style.left = (rect.left - 8) + "px";
      tooltip.style.top = (rect.bottom + 4) + "px";
      tooltip.style.zIndex = "2147483647";

      setTimeout(function() {
        let tooltipRect = tooltip.getBoundingClientRect();
        
        if (tooltipRect.right > window.innerWidth - 10) {
          tooltip.style.left = Math.max(10, window.innerWidth - tooltipRect.width - 10) + "px";
        }
        
        if (tooltipRect.bottom > window.innerHeight - 10) {
          tooltip.style.top = (rect.top - tooltipRect.height - 4) + "px";
        }
        
        if (tooltipRect.left < 10) {
          tooltip.style.left = "10px";
        }
      }, 0);
    },

    hideTooltip: function() {
      let existing = document.getElementById("contextmemo-tooltip");
      if (existing) {
        existing.remove();
      }
      isTooltipHovered = false;
    },

    remove: function(noteId) {
      let marker = activeHighlights[noteId];
      if (marker && marker.parentNode) {
        let parent = marker.parentNode;
        while (marker.firstChild) {
          parent.insertBefore(marker.firstChild, marker);
        }
        parent.removeChild(marker);
        parent.normalize();
        delete activeHighlights[noteId];
      }
    },

    removeAll: function() {
      let self = this;
      Object.keys(activeHighlights).forEach(function(noteId) {
        self.remove(noteId);
      });
    }
  };

  let noteInput = {
    container: null,
    shadow: null,

    show: function(x, y, selectedText, range) {
      this.hide();

      this.container = document.createElement("contextmemo-input");
      this.container.style.cssText = "position: fixed; left: " + x + "px; top: " + y + "px; z-index: 2147483647;";

      this.shadow = this.container.attachShadow({ mode: "closed" });

      let styles = document.createElement("style");
      styles.textContent = [
        ":host { all: initial; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; }",
        "* { box-sizing: border-box; margin: 0; padding: 0; }",
        ".floating-panel { background: #ffffff; border-radius: 14px; box-shadow: 0 12px 48px rgba(0,0,0,0.2), 0 0 0 1px rgba(0,0,0,0.05); width: 340px; overflow: hidden; }",
        ".panel-header { background: linear-gradient(135deg, #3b82f6 0%, #1d4ed8 100%); padding: 14px 18px; display: flex; align-items: center; gap: 10px; }",
        ".header-icon { width: 32px; height: 32px; background: rgba(255,255,255,0.2); border-radius: 8px; display: flex; align-items: center; justify-content: center; }",
        ".header-icon svg { width: 18px; height: 18px; fill: white; }",
        ".header-text { color: white; }",
        ".header-title { font-size: 15px; font-weight: 700; }",
        ".header-subtitle { font-size: 11px; opacity: 0.85; margin-top: 2px; }",
        ".panel-body { padding: 16px 18px; }",
        ".selected-text-box { background: #fefce8; border: 1px solid #fef08a; border-left: 4px solid #facc15; padding: 12px 14px; border-radius: 8px; margin-bottom: 14px; }",
        ".selected-label { font-size: 10px; text-transform: uppercase; letter-spacing: 0.5px; color: #a16207; font-weight: 600; margin-bottom: 6px; }",
        ".selected-content { font-size: 13px; color: #713f12; font-style: italic; line-height: 1.5; max-height: 48px; overflow: hidden; }",
        ".input-group { margin-bottom: 16px; }",
        ".input-label { display: block; font-size: 12px; font-weight: 600; color: #374151; margin-bottom: 8px; }",
        ".text-input { width: 100%; min-height: 100px; padding: 12px 14px; border: 2px solid #e5e7eb; border-radius: 10px; font-size: 14px; font-family: inherit; line-height: 1.6; resize: none; transition: border-color 0.2s, box-shadow 0.2s; }",
        ".text-input:focus { outline: none; border-color: #3b82f6; box-shadow: 0 0 0 3px rgba(59, 130, 246, 0.15); }",
        ".text-input::placeholder { color: #9ca3af; }",
        ".text-input.error { border-color: #ef4444; }",
        ".button-group { display: flex; gap: 10px; }",
        ".btn { flex: 1; padding: 12px 16px; border-radius: 10px; font-size: 14px; font-weight: 600; cursor: pointer; border: none; transition: all 0.2s; display: flex; align-items: center; justify-content: center; gap: 6px; }",
        ".btn-cancel { background: #f3f4f6; color: #4b5563; }",
        ".btn-cancel:hover { background: #e5e7eb; }",
        ".btn-save { background: linear-gradient(135deg, #3b82f6 0%, #1d4ed8 100%); color: white; }",
        ".btn-save:hover { opacity: 0.92; transform: translateY(-1px); }",
        ".btn-save:active { transform: translateY(0); }",
        ".btn svg { width: 16px; height: 16px; }",
        ".hint { font-size: 11px; color: #9ca3af; margin-top: 10px; text-align: center; }"
      ].join(" ");

      let previewText = selectedText.length > 60 ? selectedText.substring(0, 60) + "..." : selectedText;

      let panel = document.createElement("div");
      panel.className = "floating-panel";
      panel.innerHTML = [
        '<div class="panel-header">',
        '  <div class="header-icon">',
        '    <svg viewBox="0 0 24 24"><path d="M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25zM20.71 7.04c.39-.39.39-1.02 0-1.41l-2.34-2.34c-.39-.39-1.02-.39-1.41 0l-1.83 1.83 3.75 3.75 1.83-1.83z"/></svg>',
        '  </div>',
        '  <div class="header-text">',
        '    <div class="header-title">Add Note</div>',
        '    <div class="header-subtitle">Annotate your selection</div>',
        '  </div>',
        '</div>',
        '<div class="panel-body">',
        '  <div class="selected-text-box">',
        '    <div class="selected-label">Selected Text</div>',
        '    <div class="selected-content">"' + this.escapeHtml(previewText) + '"</div>',
        '  </div>',
        '  <div class="input-group">',
        '    <label class="input-label">Your Note</label>',
        '    <textarea class="text-input" placeholder="Type your note here..."></textarea>',
        '  </div>',
        '  <div class="button-group">',
        '    <button class="btn btn-cancel">',
        '      <svg fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12"></path></svg>',
        '      Cancel',
        '    </button>',
        '    <button class="btn btn-save">',
        '      <svg fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 13l4 4L19 7"></path></svg>',
        '      Save',
        '    </button>',
        '  </div>',
        '  <div class="hint">Press Ctrl+Enter to save quickly</div>',
        '</div>'
      ].join("");

      this.shadow.appendChild(styles);
      this.shadow.appendChild(panel);
      document.body.appendChild(this.container);

      let textarea = this.shadow.querySelector(".text-input");
      let cancelButton = this.shadow.querySelector(".btn-cancel");
      let saveButton = this.shadow.querySelector(".btn-save");

      setTimeout(function() { textarea.focus(); }, 100);

      let self = this;

      cancelButton.addEventListener("click", function(e) {
        e.preventDefault();
        e.stopPropagation();
        self.hide();
      });

      saveButton.addEventListener("click", function(e) {
        e.preventDefault();
        e.stopPropagation();
        
        let noteContent = textarea.value.trim();
        if (!noteContent) {
          textarea.classList.add("error");
          textarea.placeholder = "Please enter a note before saving...";
          textarea.focus();
          return;
        }

        let note = {
          id: "note_" + Date.now() + "_" + Math.random().toString(36).substr(2, 9),
          url: window.location.href,
          content: noteContent,
          selectedText: selectedText,
          domLocator: domHelper.serializeSelection(range),
          createdAt: Date.now()
        };

        storage.save(note).then(function() {
          let restoredRange = domHelper.restoreSelection(note.domLocator);
          if (restoredRange) {
            highlighter.create(restoredRange, note.id, note.content);
          }
          self.hide();
        });
      });

      textarea.addEventListener("input", function() {
        textarea.classList.remove("error");
        textarea.placeholder = "Type your note here...";
      });

      textarea.addEventListener("keydown", function(e) {
        if (e.key === "Escape") {
          e.preventDefault();
          self.hide();
        } else if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
          e.preventDefault();
          saveButton.click();
        }
      });

      panel.addEventListener("mousedown", function(e) {
        e.stopPropagation();
      });

      setTimeout(function() {
        let rect = self.container.getBoundingClientRect();
        if (rect.right > window.innerWidth - 10) {
          self.container.style.left = Math.max(10, window.innerWidth - rect.width - 10) + "px";
        }
        if (rect.bottom > window.innerHeight - 10) {
          self.container.style.top = Math.max(10, window.innerHeight - rect.height - 10) + "px";
        }
        if (rect.left < 10) {
          self.container.style.left = "10px";
        }
        if (rect.top < 10) {
          self.container.style.top = "10px";
        }
      }, 0);
    },

    escapeHtml: function(text) {
      let div = document.createElement("div");
      div.textContent = text;
      return div.innerHTML;
    },

    hide: function() {
      if (this.container) {
        this.container.remove();
        this.container = null;
        this.shadow = null;
      }
    }
  };

  function loadPageHighlights() {
    storage.getForCurrentPage().then(function(notes) {
      highlighter.removeAll();
      notes.forEach(function(note) {
        let range = domHelper.restoreSelection(note.domLocator);
        if (range) {
          highlighter.create(range, note.id, note.content);
        }
      });
    });
  }

  document.addEventListener("mouseup", function(e) {
    if (e.target.closest && (e.target.closest("contextmemo-input") || e.target.closest("contextmemo-tooltip"))) return;
    
    let selection = window.getSelection();
    if (selection && selection.toString().trim() && selection.rangeCount > 0) {
      currentSelection = selection.toString();
      currentRange = selection.getRangeAt(0).cloneRange();
    }
  });

  document.addEventListener("mousedown", function(e) {
    if (e.target.closest && !e.target.closest("contextmemo-input") && !e.target.closest("contextmemo-tooltip") && !e.target.closest("contextmemo-highlight")) {
      highlighter.hideTooltip();
    }
  });

  chrome.runtime.onMessage.addListener(function(message, sender, sendResponse) {
    if (message.type === "OPEN_NOTE_INPUT") {
      if (currentSelection && currentRange) {
        let rect = currentRange.getBoundingClientRect();
        let x = rect.left + window.scrollX;
        let y = rect.bottom + window.scrollY + 10;
        
        if (rect.left === 0 && rect.top === 0) {
          x = window.innerWidth / 2 - 170;
          y = window.innerHeight / 2 - 150;
        }
        
        noteInput.show(x, y, currentSelection, currentRange);
      }
      sendResponse({ success: true });
    }

    if (message.type === "REMOVE_HIGHLIGHT") {
      highlighter.remove(message.noteId);
      sendResponse({ success: true });
    }

    if (message.type === "STORAGE_UPDATED") {
      loadPageHighlights();
      sendResponse({ success: true });
    }

    return true;
  });

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", loadPageHighlights);
  } else {
    loadPageHighlights();
  }

  document.addEventListener("visibilitychange", function() {
    if (document.visibilityState === "visible") {
      loadPageHighlights();
    }
  });
})();
