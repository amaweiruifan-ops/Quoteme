// Starter catalogue. Runs automatically the first time the server starts with an empty database.
// Quotes are only included for public-domain works (published before 1929 in the US).
// Modern books are listed without quotes so your users can add their own favourites.
const db = require('./db');

const GENRES = ['Classic', 'Gothic & Horror', 'Romance', "Children's & Fairy Tale", 'Fantasy', 'YA Fantasy', 'Literary Fiction', 'Science Fiction', 'Mystery'];

const BOOKS = [
  { title: 'Pride and Prejudice', author: 'Jane Austen', year: 1813, genre: 'Romance', quotes: [
    ['It is a truth universally acknowledged, that a single man in possession of a good fortune, must be in want of a wife.', 'Opening line'],
    ['I could easily forgive his pride, if he had not mortified mine.', 'Elizabeth Bennet'],
    ['There is a stubbornness about me that never can bear to be frightened at the will of others. My courage always rises at every attempt to intimidate me.', 'Elizabeth Bennet'],
  ]},
  { title: 'Jane Eyre', author: 'Charlotte Brontë', year: 1847, genre: 'Classic', quotes: [
    ['I am no bird; and no net ensnares me: I am a free human being with an independent will.', 'Jane Eyre'],
    ['Reader, I married him.', 'Chapter 38'],
  ]},
  { title: 'Wuthering Heights', author: 'Emily Brontë', year: 1847, genre: 'Gothic & Horror', quotes: [
    ['Whatever our souls are made of, his and mine are the same.', 'Catherine Earnshaw'],
  ]},
  { title: 'Frankenstein', author: 'Mary Shelley', year: 1818, genre: 'Gothic & Horror', quotes: [
    ['Beware; for I am fearless, and therefore powerful.', 'The Creature'],
    ['Nothing is so painful to the human mind as a great and sudden change.', 'Victor Frankenstein'],
  ]},
  { title: 'Dracula', author: 'Bram Stoker', year: 1897, genre: 'Gothic & Horror', quotes: [
    ['Welcome to my house! Enter freely and of your own will!', 'Count Dracula'],
  ]},
  { title: 'A Tale of Two Cities', author: 'Charles Dickens', year: 1859, genre: 'Classic', quotes: [
    ['It was the best of times, it was the worst of times, it was the age of wisdom, it was the age of foolishness.', 'Opening line'],
    ['It is a far, far better thing that I do, than I have ever done; it is a far, far better rest that I go to than I have ever known.', 'Sydney Carton'],
  ]},
  { title: 'Moby-Dick', author: 'Herman Melville', year: 1851, genre: 'Classic', quotes: [
    ['Call me Ishmael.', 'Opening line'],
  ]},
  { title: 'The Picture of Dorian Gray', author: 'Oscar Wilde', year: 1890, genre: 'Classic', quotes: [
    ['The only way to get rid of a temptation is to yield to it.', 'Lord Henry'],
    ['There is only one thing in the world worse than being talked about, and that is not being talked about.', 'Lord Henry'],
  ]},
  { title: 'The Great Gatsby', author: 'F. Scott Fitzgerald', year: 1925, genre: 'Literary Fiction', quotes: [
    ['So we beat on, boats against the current, borne back ceaselessly into the past.', 'Closing line'],
  ]},
  { title: 'Little Women', author: 'Louisa May Alcott', year: 1868, genre: 'Classic', quotes: [
    ["I'm not afraid of storms, for I'm learning how to sail my ship.", 'Amy March'],
  ]},
  { title: 'Anne of Green Gables', author: 'L. M. Montgomery', year: 1908, genre: "Children's & Fairy Tale", quotes: [
    ["Isn't it nice to think that tomorrow is a new day with no mistakes in it yet?", 'Anne Shirley'],
  ]},
  { title: "Alice's Adventures in Wonderland", author: 'Lewis Carroll', year: 1865, genre: 'Fantasy', quotes: [
    ['Curiouser and curiouser!', 'Alice'],
    ["Oh, you can't help that, we're all mad here.", 'The Cheshire Cat'],
    ["Who in the world am I? Ah, that's the great puzzle!", 'Alice'],
  ]},
  { title: 'Through the Looking-Glass', author: 'Lewis Carroll', year: 1871, genre: 'Fantasy', quotes: [
    ["Why, sometimes I've believed as many as six impossible things before breakfast.", 'The White Queen'],
  ]},
  { title: 'Peter Pan', author: 'J. M. Barrie', year: 1911, genre: 'Fantasy', quotes: [
    ['All children, except one, grow up.', 'Opening line'],
    ['To die will be an awfully big adventure.', 'Peter Pan'],
    ['Second to the right, and straight on till morning.', 'Peter Pan'],
  ]},
  { title: 'The Wonderful Wizard of Oz', author: 'L. Frank Baum', year: 1900, genre: 'Fantasy', quotes: [
    ['There is no place like home.', 'Dorothy'],
  ]},
  { title: 'The Secret Garden', author: 'Frances Hodgson Burnett', year: 1911, genre: "Children's & Fairy Tale", quotes: [
    ['If you look the right way, you can see that the whole world is a garden.', 'Mary Lennox'],
  ]},
  { title: 'The Jungle Book', author: 'Rudyard Kipling', year: 1894, genre: "Children's & Fairy Tale", quotes: [
    ['For the strength of the Pack is the Wolf, and the strength of the Wolf is the Pack.', 'The Law of the Jungle'],
  ]},
  // Modern YA fantasy — listed so readers can add quotes
  { title: 'Six of Crows', author: 'Leigh Bardugo', year: 2015, genre: 'YA Fantasy', quotes: [] },
  { title: 'The Cruel Prince', author: 'Holly Black', year: 2018, genre: 'YA Fantasy', quotes: [] },
  { title: 'Throne of Glass', author: 'Sarah J. Maas', year: 2012, genre: 'YA Fantasy', quotes: [] },
  { title: 'An Ember in the Ashes', author: 'Sabaa Tahir', year: 2015, genre: 'YA Fantasy', quotes: [] },
  { title: 'Children of Blood and Bone', author: 'Tomi Adeyemi', year: 2018, genre: 'YA Fantasy', quotes: [] },
];

function seedIfEmpty() {
  const { n } = db.prepare('SELECT COUNT(*) AS n FROM books').get();
  if (n > 0) return false;
  const addBook = db.prepare('INSERT INTO books (title, author, year, genre) VALUES (?, ?, ?, ?)');
  const addQuote = db.prepare('INSERT INTO quotes (book_id, text, speaker) VALUES (?, ?, ?)');
  db.transaction(() => {
    for (const b of BOOKS) {
      const { lastInsertRowid } = addBook.run(b.title, b.author, b.year, b.genre);
      for (const [text, speaker] of b.quotes) addQuote.run(lastInsertRowid, text, speaker);
    }
  })();
  return true;
}

module.exports = { seedIfEmpty, GENRES };

if (require.main === module) {
  console.log(seedIfEmpty() ? 'Seeded starter catalogue.' : 'Database already has books; nothing to do.');
}