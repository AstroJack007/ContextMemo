# ContextMemo Annotator

A Chrome Extension that allows users to highlight text on any webpage, attach persistent notes, and have these notes reappear automatically whenever the page is revisited.

## Features

- **Context Menu Integration**: Right-click on selected text to add a note
- **Persistent Highlights**: Notes and highlights persist across page reloads
- **Shadow DOM UI**: Isolated styling for the note input UI
- **Dashboard Popup**: View, search, and manage all notes
- **Cross-tab Sync**: Real-time synchronization across tabs
- **Export**: Export notes as JSON or Markdown

## Installation

### Development Mode

1. Clone the repository
2. Install dependencies:
   ```bash
   npm install
   ```
3. Build the extension:
   ```bash
   npm run build
   ```
4. Copy static files to dist:
   ```bash
   cp -r public/* dist/
   ```
5. Open Chrome and navigate to `chrome://extensions/`
6. Enable "Developer mode" (toggle in top right)
7. Click "Load unpacked"
8. Select the `dist` folder

### Required Files in `dist/`:
- `manifest.json`
- `service-worker.js`
- `content.js`
- `index.html`
- `assets/` (built React files)

## Usage

1. **Create a Note**:
   - Select text on any webpage
   - Right-click and choose "Add ContextMemo"
   - Enter your note in the popup and click Save

2. **View Notes**:
   - Click the extension icon to open the dashboard
   - Toggle between "This Page" and "All Notes" views
   - Use the search bar to filter notes

3. **Delete Notes**:
   - Hover over a highlight and click "Delete Note"
   - Or use the delete button in the dashboard

4. **Export Notes**:
   - Click "JSON" or "Markdown" in the dashboard footer

## DOM Anchoring Strategy

This extension uses a **hybrid DOM anchoring system**:

### Primary: XPath-based Location
- Generates XPath for the start and end elements of the selection
- Stores character offsets within text nodes
- Fast and precise for unchanged DOM structures

### Fallback: Fuzzy Text Matching
- Stores the selected text along with surrounding context (50 chars before/after)
- When XPath fails, searches for the text pattern in the document
- Handles minor DOM changes like added/removed elements

### Data Structure
```json
{
  "startXPath": "/html/body/div[1]/p[2]",
  "startOffset": 10,
  "endXPath": "/html/body/div[1]/p[2]",
  "endOffset": 45,
  "selectedText": "the actual selected text",
  "contextBefore": "50 characters before...",
  "contextAfter": "50 characters after..."
}
```

## Storage Schema

All data is stored in `chrome.storage.local`:

```json
{
  "notes": [
    {
      "id": "note_1234567890_abc123def",
      "url": "https://example.com/page",
      "content": "User's note content",
      "selectedText": "The highlighted text",
      "domLocator": { ... },
      "createdAt": 1699999999999
    }
  ]
}
```

## Technical Architecture

### Service Worker (`service-worker.js`)
- Creates context menu on extension install
- Routes messages between popup and content scripts
- Listens for storage changes to sync across tabs

### Content Script (`content.js`)
- Injects into all web pages
- Handles DOM manipulation and highlighting
- Creates Shadow DOM UI for note input
- Restores highlights on page load

### React Dashboard (`src/App.jsx`)
- Popup UI for managing notes
- Search and filter functionality
- Export capabilities

## Development

```bash
# Install dependencies
npm install

# Development (with hot reload for React)
npm run dev

# Build for production
npm run build
```

## Browser Compatibility

- Chrome 88+ (Manifest V3 support)
- Edge 88+ (Chromium-based)

This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://github.com/vercel/next.js/tree/canary/packages/create-next-app).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.js`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
