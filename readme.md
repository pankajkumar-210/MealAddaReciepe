# Meal Finder

A polished recipe discovery interface built with HTML5, CSS3, and vanilla JavaScript. Search thousands of recipes by name or ingredient, explore curated categories, get surprise recommendations, and save your favourites — all wrapped in a clean, editorial design inspired by food magazines.

## Features

- **Recipe Search** — Search by name, ingredient, or keyword with real-time results
- **Surprise Me** — Discover a random recipe with one click
- **Category Browsing** — Quick Meals, Vegetarian, High Protein, Breakfast, Dessert, and Healthy presets
- **Recipe Details** — Full ingredient lists, step-by-step instructions, prep time, servings, cuisine, and dietary tags
- **Save Recipes** — Bookmark favourites to localStorage for quick access
- **Responsive Design** — Optimised for desktop, tablet, and mobile
- **Accessible** — Semantic HTML, ARIA attributes, keyboard navigation, focus management, and reduced-motion support

## Technologies

| Layer      | Stack                                     |
|------------|-------------------------------------------|
| Markup     | HTML5, semantic elements, `<dialog>`       |
| Styling    | CSS3 custom properties, Grid, Flexbox      |
| Logic      | Vanilla JavaScript (ES2020+, async/await)  |
| Typography | Newsreader (serif headings), DM Sans (body)|
| API        | Spoonacular Recipe API                     |
| Storage    | localStorage (saved recipes)               |

## Architecture

```
index.html   → Semantic page structure, inline SVG icons, no dependencies
style.css    → Design tokens, component styles, responsive breakpoints
script.js    → API integration, DOM rendering, state management, event handling
```

The app follows a simple, maintainable pattern:

1. **script.js** sends requests only to the same-origin `/api/proxy` endpoint
2. **DOM** object caches all element references at startup
3. **Helper functions** handle escaping, URL building, and fallback images
4. **Render functions** build cards, detail views, and status states from data
5. **Async API functions** manage fetch, loading states, and error recovery
6. **Event listeners** bind search, random, category, modal, and navigation interactions

## Getting Started

### 1. Get an API key

Sign up at [spoonacular.com/food-api](https://spoonacular.com/food-api) for a free API key.

### 2. Configure the key

In Vercel, add `SPOONACULAR_API_KEY` as an environment variable. Never place it in
`script.js`, `config.js`, or another browser-loaded file.

### 3. Run locally

Serve the files with any static server:

```bash
# Python
python -m http.server 8000

# Node.js (npx)
npx serve .

# VS Code
# Use the Live Server extension
```

Open `http://localhost:8000` in your browser.

The local static server does not emulate the `/api/proxy` serverless function.
For local proxy testing, use the Vercel CLI:

```bash
npx vercel dev
```

## API Key Security

> **Important:** The API key is visible in the browser's network requests. This is an inherent limitation of client-only applications. The key cannot be meaningfully hidden through obfuscation.

The included Vercel serverless function keeps the key in
`SPOONACULAR_API_KEY` on the server and permits only approved Spoonacular routes.

## Limitations

- Free Spoonacular tier has daily request limits (150 requests/day)
- Saved recipes store metadata only — viewing details requires a fresh API call
- No user accounts or cloud sync — saves are browser-local
- Some recipes may lack images, instructions, or nutritional data

## Browser Support

Modern browsers supporting CSS custom properties, Grid, `<dialog>`, and ES2020+:
Chrome 90+, Firefox 90+, Safari 15.4+, Edge 90+.

## License

MIT
