// Campaign links: kiwiguide.app/go/<name> (kiwiguide.blacksands.app/go/<name> works too: it redirects to kiwiguide.app first).
// One line per campaign: lowercase name, destination, and a comment saying what it's for.
// A destination starting with / is a page on this site. App Store links get ct=<name> added automatically.
export default {
  test: "/", // checks the link works; goes to the home page
  poster: "https://apps.apple.com/app/apple-store/id6818057796?pt=128674950&mt=8", // QR code on the new posters
  card: "https://apps.apple.com/app/apple-store/id6818057796?pt=128674950&mt=8", // QR code on the cards
  "reddit-nov": "/", // Reddit posts, November 2026; home page since much of Reddit is read on computers
  "reddit-nov-app": "https://apps.apple.com/app/apple-store/id6818057796?pt=128674950&mt=8", // Reddit, November 2026, straight to the App Store
  rings: "https://apps.apple.com/app/apple-store/id6818057796?pt=128674950&mt=8", // Lord of the Rings fans: the Rings app and the LOTR blog posts, straight to the App Store
};
