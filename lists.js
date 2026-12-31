// Every list in the app is one entry here. To add a list, add an entry.
//   id          stable key stored with each item (never change it)
//   name        shown on the home tile and in the header
//   placeholder hint in the add box
//   icon        SVG path data, 24x24, drawn as a stroke
//   map         true = items are places: tap one to see it on Google Maps
//   lookup      name of a lookup in lookups.js: typed text is matched and confirmed before adding
export const lists = [
  {
    id: 'food',
    name: 'Food',
    placeholder: 'Restaurant',
    map: true,
    icon: 'M6 3v6a2 2 0 0 0 4 0V3M8 3v18M17 21V3c-2 1.5-3 4-3 7v3h3',
  },
  {
    id: 'movies',
    name: 'Movies',
    placeholder: 'Movie',
    lookup: 'movie',
    icon: 'M5 4h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zM7.5 4v16M16.5 4v16M3 9h4.5M3 15h4.5M16.5 9H21M16.5 15H21',
  },
];
