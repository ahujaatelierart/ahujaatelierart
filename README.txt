AHUJA ATELIER ART — WEBSITE
You Think. We Design.

A static storefront for Ahuja Atelier Art, built to the structure of anciq.com and
rebranded for an Indian canvas-print and wall-art studio.

------------------------------------------------------------------
PREVIEW LOCALLY
------------------------------------------------------------------
From this folder, run:

    python3 -m http.server 8000

Then open http://localhost:8000/

All routes are hash routes:
    #/                         home
    #/collections              all collections
    #/collections/landscape    a collection (infinite scroll)
    #/products/<handle>        a product
    #/pages/gallery-wall       gallery wall builder
    #/cart                     cart
    #/wishlist                 wishlist
    #/pages/faqs               help centre
    #/policies/shipping-policy shipping & returns
    #/blogs/news               journal
    #/tools/track-order        track an order

------------------------------------------------------------------
DEPLOY TO GITHUB PAGES
------------------------------------------------------------------
Push this folder to a GitHub repository (index.html and CNAME at the root).
In GitHub: Settings -> Pages -> Deploy from a branch (main / root).
No build step is required.

Custom domains:
  - Primary domain in CNAME: ahujaatelierart.com
  - Secondary domain (ahujaatelierart.in): configure a 301/permanent redirect
    at your DNS registrar or Cloudflare to https://ahujaatelierart.com.

Forms: app.js opens a pre-filled WhatsApp message (with a mailto fallback)
so the site works as pure static hosting without a server.

------------------------------------------------------------------
EDIT CONTENT
------------------------------------------------------------------
Everything lives in site-data.js:
  brand, tagline, whatsappNumber, email, instagram, site URL
  sizes + prices (rupees)          frames (solid wood, gallery wrap + rolled canvas)
  collections (handles/titles)     products (title, image, tags)
  heroSlides / heroTiles           reels (MP4 + cover + shop link)
  faqs, testimonials, blog         pages, policies

Products carry collection tags. A product can appear in several collections —
search its "tags" array and add or remove collection handles.

Frames:
  swatch, border and grain images are in assets/frames/
  the same five frame IDs (wrap, rolled, black, gold, light) are used by the product page,
  cart, gallery wall and View in your room.

Reels:
  assets/reels/1.mp4 … 5.mp4 with matching .jpg covers.
  To use a new reel, drop the MP4 and a 9:16 JPG cover into assets/reels and add
  an object to "reels" in site-data.js.

------------------------------------------------------------------
FEATURES
------------------------------------------------------------------
- Home hero: sliding banner, two drifting collection tiles and a reel video tile
  that plays each reel for up to 12 seconds with progress bars.
- Mega menus for Nature Series, Classical Indian, Neo Modern and Shop By Collection.
- Collection pages with automatic infinite scroll and a collection-specific FAQ.
- Product pages with size, frame, quantity, frame thumbnails, related art and
  pre-filled WhatsApp ordering.
- View in your room: true-to-scale room preview with adjustable wall width,
  draggable art, frame/size picker and camera AR with distance calibration.
  Camera access requires HTTPS (GitHub Pages provides it) and a user gesture.
- Gallery Wall builder: sets of 2–6, row/grid/salon layouts, true-to-scale wall,
  frame picker and a "View in your room" set preview.
- Instagram reel wall: autoplay only in view, one audible reel at a time.
- Cart in localStorage under "aa_cart"; wishlist under "aa_wish".
- WhatsApp & email-backed enquiry, B2B, contact and newsletter forms.
- Animated page curtain between routes (brand monogram + progress line), with reduced-motion support.
- Fully responsive (phone, tablet, desktop) with reduced-motion support.

------------------------------------------------------------------
ASSETS
------------------------------------------------------------------
assets/art/     127 canvas artworks (JPG)
assets/frames/  wood grain, swatches and moulding borders (generated for this build)
assets/reels/   five vertical MP4 reels + JPG covers

------------------------------------------------------------------
CONTACT
------------------------------------------------------------------
WhatsApp  +91 83840 77188  (wa.me/918384077188)
Email     ahujaatelierart@gmail.com
Instagram @atelierahuja
Site      https://ahujaatelierart.com
